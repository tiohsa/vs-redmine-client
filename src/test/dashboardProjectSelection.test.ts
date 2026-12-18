import * as assert from "assert";
import * as vscode from "vscode";
import { clearProjectSelection, getProjectSelection, setProjectSelection } from "../layers/extension-host/features/connection";
import { DashboardStateStore } from "../layers/extension-host/features/dashboard";
import { DashboardProjectService } from "../layers/extension-host/features/dashboard";
import { waitForExtensionConnectionReset, withConfiguration } from "./helpers/configuration";

type ConfigUpdateInterceptor = (
  key: string,
  value: unknown,
  target: vscode.ConfigurationTarget | boolean | null | undefined,
  delegate: () => Thenable<void>,
) => Thenable<void>;

const withConfigurationUpdateInterceptor = async (
  intercept: ConfigUpdateInterceptor,
  operation: () => Promise<void>,
): Promise<void> => {
  const original = Object.getOwnPropertyDescriptor(vscode.workspace, "getConfiguration");
  const originalGetConfiguration = vscode.workspace.getConfiguration.bind(vscode.workspace);
  Object.defineProperty(vscode.workspace, "getConfiguration", {
    configurable: true,
    value: (section?: string, scope?: vscode.ConfigurationScope | null): vscode.WorkspaceConfiguration => {
      const real = originalGetConfiguration(section, scope);
      if (section !== "redmine-client") {
        return real;
      }
      return {
        get: real.get.bind(real),
        has: real.has.bind(real),
        inspect: real.inspect.bind(real),
        update: (
          key: string,
          value: unknown,
          configTarget?: vscode.ConfigurationTarget | boolean | null,
          overrideInLanguage?: boolean,
        ) => intercept(key, value, configTarget, () => real.update(key, value, configTarget, overrideInLanguage)),
      };
    },
  });
  try {
    await operation();
  } finally {
    if (original) {
      Object.defineProperty(vscode.workspace, "getConfiguration", original);
    } else {
      Reflect.deleteProperty(vscode.workspace, "getConfiguration");
    }
  }
};

const createService = () => {
  const store = new DashboardStateStore();
  let projects = [{ id: 1, name: "Alpha", identifier: "alpha", level: 0 }, { id: 2, name: "Beta", identifier: "beta", level: 0 }];
  const service = new DashboardProjectService({
    context: {
      store, notifyOperationStarted: () => undefined, notifySuccess: () => undefined,
      notifyError: () => undefined, notifyToast: () => undefined, onTicketsRefreshed: () => undefined,
    },
    getProjects: () => projects,
    setProjects: next => { projects = next.map(project => ({ ...project, identifier: project.identifier ?? "" })); },
    resetTickets: project => store.update({ selectedProject: project }),
    loadTickets: async () => undefined,
  });
  return service;
};

suite("Dashboard プロジェクト選択の永続化", () => {
  const keys = ["selectedProjectId", "selectedProjectName", "defaultProjectId"] as const;
  const previous = new Map<string, string | undefined>();
  const update = (key: string, value: string | undefined) => vscode.workspace.getConfiguration("redmine-client")
    .update(key, value, vscode.ConfigurationTarget.Global);

  suiteSetup(() => {
    for (const key of keys) {
      previous.set(key, vscode.workspace.getConfiguration("redmine-client").inspect<string>(key)?.globalValue);
    }
  });
  setup(async () => {
    await waitForExtensionConnectionReset();
    await clearProjectSelection();
    await update("defaultProjectId", "1");
  });
  suiteTeardown(async () => {
    for (const key of keys) { await update(key, previous.get(key)); }
  });

  test("保存済みプロジェクトから全プロジェクトへ切り替えた状態を再生成後も復元する", async () => {
    await setProjectSelection(2, "Beta");
    const service = createService();
    assert.strictEqual(service.getResolvedProject()?.id, 2);
    await service.selectProject();
    assert.strictEqual(service.getResolvedProject(), undefined);
    assert.deepStrictEqual(getProjectSelection(), { allProjects: true });
    assert.strictEqual(vscode.workspace.getConfiguration("redmine-client").get("selectedProjectName"), "");
    assert.strictEqual(createService().getResolvedProject(), undefined, "数字の既定プロジェクトへ戻らない");
    await update("defaultProjectId", "alpha");
    assert.strictEqual(createService().getResolvedProject(), undefined, "identifier の既定プロジェクトへも戻らない");
  });

  test("未設定と従来の保存済みIDは従来どおり解決し、明示的な全選択と区別する", async () => {
    assert.strictEqual(createService().getResolvedProject()?.id, 1);
    await setProjectSelection(2, "Beta");
    assert.deepStrictEqual(createService().getResolvedProject(), { id: 2, name: "Beta" });
    await update("selectedProjectId", "invalid");
    assert.strictEqual(createService().getResolvedProject()?.id, 1);
    await createService().selectProject();
    await clearProjectSelection();
    assert.strictEqual(createService().getResolvedProject()?.id, 1);
  });

  test("全プロジェクトから通常プロジェクトへ戻した選択も再生成後に復元する", async () => {
    const service = createService();
    await service.selectProject();
    await service.selectProject(2);
    assert.deepStrictEqual(getProjectSelection(), { id: 2, name: "Beta" });
    assert.deepStrictEqual(createService().getResolvedProject(), { id: 2, name: "Beta" });
  });

  test("連続した範囲変更は要求順に保存し、接続切替では全プロジェクトの選択も消去する", async () => {
    const service = createService();
    await Promise.all([service.selectProject(2), service.selectProject(), service.selectProject(1)]);
    assert.deepStrictEqual(getProjectSelection(), { id: 1, name: "Alpha" });
    await service.selectProject();
    await service.resetForConnectionChange();
    assert.strictEqual(getProjectSelection().allProjects, undefined);
    assert.strictEqual(getProjectSelection().id, undefined);
    assert.strictEqual(createService().getResolvedProject()?.id, 1);
  });

  test("resetForConnectionChange を連続呼び出ししても最新世代のみ設定クリアを実行する", async () => {
    const service = createService();
    let markStarted!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let clearIdUpdateCount = 0;

    await withConfigurationUpdateInterceptor(async (key, value, _target, delegate) => {
      if (key === "selectedProjectId" && value === "2") {
        markStarted();
        await gate;
      }
      if (key === "selectedProjectId" && value === undefined) {
        clearIdUpdateCount++;
      }
      return delegate();
    }, async () => {
      try {
        const pendingSelect = service.selectProject(2);
        await started;
        const firstReset = service.resetForConnectionChange();
        const secondReset = service.resetForConnectionChange();
        release();
        await Promise.all([pendingSelect, firstReset, secondReset]);
      } finally {
        release();
      }
    });

    assert.strictEqual(clearIdUpdateCount, 1);
    assert.strictEqual(getProjectSelection().id, undefined);
    assert.strictEqual(getProjectSelection().name, undefined);
  });

  test("clearProjectSelection は未設定時に不要な設定更新を発行しない", async () => {
    await clearProjectSelection();
    let updateCalls = 0;

    await withConfigurationUpdateInterceptor((_key, _value, _target, delegate) => {
      updateCalls++;
      return delegate();
    }, async () => {
      await clearProjectSelection();
    });

    assert.strictEqual(updateCalls, 0);
    assert.deepStrictEqual(getProjectSelection(), { id: undefined, name: undefined });
  });

  test("resetForConnectionChange で設定クリアが失敗しても後続の選択とリセットを継続できる", async () => {
    const service = createService();
    await setProjectSelection(2, "Beta");
    let shouldFail = true;

    await withConfigurationUpdateInterceptor((key, value, _target, delegate) => {
      if (shouldFail && key === "selectedProjectId" && value === undefined) {
        shouldFail = false;
        return Promise.reject(new Error("config write failed"));
      }
      return delegate();
    }, async () => {
      await assert.rejects(() => service.resetForConnectionChange(), /config write failed/);
      await service.selectProject();
      assert.deepStrictEqual(getProjectSelection(), { allProjects: true });
      await service.resetForConnectionChange();
      assert.strictEqual(getProjectSelection().allProjects, undefined);
      assert.strictEqual(getProjectSelection().id, undefined);
    });
  });

  test("withConfiguration で baseUrl を切替・復元した直後の選択保存が残留リセットで上書きされない", async () => {
    const extension = vscode.extensions.getExtension("tiohsa.redmine-client");
    assert.ok(extension);
    await extension.activate();

    await withConfiguration("baseUrl", "https://selection-race-a.invalid/", async () => {
      await vscode.workspace.getConfiguration("redmine-client").update(
        "baseUrl",
        "https://selection-race-b.invalid/",
        vscode.ConfigurationTarget.Global,
      );
    });
    await setProjectSelection(2, "Beta");
    assert.strictEqual(createService().getResolvedProject()?.id, 2);
  });
});
