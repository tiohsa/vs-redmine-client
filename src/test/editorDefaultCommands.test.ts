import * as assert from "assert";
import type { EditorDefaultField } from "../layers/extension-host/features/connection";
import { configureEditorDefaults } from "../layers/extension-host/features/ticket-workspace";
import type { getTicketEditorDefaults } from "../layers/extension-host/features/ticket-workspace";

const sampleDefaults: ReturnType<typeof getTicketEditorDefaults> = {
  subject: "Default Subject",
  description: "",
  metadata: {
    tracker: "Bug",
    priority: "Normal",
    status: "New",
    start_date: "0",
    due_date: "+7",
    children: [],
  },
};

suite("configureEditorDefaults QuickPick command", () => {
  test("フィールド項目を選択すると configureField が該当フィールドで呼ばれる", async () => {
    const configuredFields: EditorDefaultField[] = [];
    let resetCalled = false;
    let capturedLabels: string[] = [];

    await configureEditorDefaults({
      getDefaults: () => sampleDefaults,
      showQuickPick: async (items) => {
        capturedLabels = items.map((item) => item.label);
        return items.find((item) => item.field === "tracker");
      },
      configureField: async (field) => {
        configuredFields.push(field);
      },
      resetDefaults: async () => {
        resetCalled = true;
      },
    });

    assert.deepStrictEqual(configuredFields, ["tracker"]);
    assert.strictEqual(resetCalled, false);
    assert.ok(capturedLabels.includes("Subject"));
    assert.ok(capturedLabels.includes("Due date"));
  });

  test("リセット項目を選択すると resetDefaults が呼ばれる", async () => {
    const configuredFields: EditorDefaultField[] = [];
    let resetCalled = false;

    await configureEditorDefaults({
      getDefaults: () => sampleDefaults,
      showQuickPick: async (items) => items.find((item) => item.action === "reset"),
      configureField: async (field) => {
        configuredFields.push(field);
      },
      resetDefaults: async () => {
        resetCalled = true;
      },
    });

    assert.deepStrictEqual(configuredFields, []);
    assert.strictEqual(resetCalled, true);
  });

  test("QuickPick をキャンセルすると何も呼ばれない", async () => {
    let configured = false;
    let resetCalled = false;

    await configureEditorDefaults({
      getDefaults: () => sampleDefaults,
      showQuickPick: async () => undefined,
      configureField: async () => {
        configured = true;
      },
      resetDefaults: async () => {
        resetCalled = true;
      },
    });

    assert.strictEqual(configured, false);
    assert.strictEqual(resetCalled, false);
  });
});
