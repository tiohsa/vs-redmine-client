import * as assert from "assert";
import * as vscode from "vscode";
import { DashboardStateStore } from "../layers/extension-host/features/dashboard";
import { DashboardUnsyncedService } from "../layers/extension-host/features/dashboard";
import { createSyncEngine } from "../layers/extension-host/features/sync-core";
import { getCurrentConnectionScope } from "../layers/extension-host/features/connection";
import { addOfflineTicketUpdateAsync, getOfflineSyncQueue, initializeOfflineSyncStore, replaceOfflineSyncQueueAsync } from "../layers/extension-host/features/sync-core";
import { clearConflictContext, registerConflictContext } from "../layers/extension-host/features/sync-core";
import { clearRegistry, registerTicketEditor } from "../layers/extension-host/features/sync-core";
import type { ConflictContext } from "../layers/extension-host/features/sync-core";
import { createTestMemento } from "./helpers/vscodeMemento";
import { createEditorStub } from "./helpers/editorStubs";
import { validateDashboardMessage } from "../layers/extension-host/features/dashboard";

suite("Dashboard conflict review", () => {
  const ticketId = 72;
  const uri = "test://tickets/72";
  const scope = getCurrentConnectionScope();
  const originalOpenTextDocument = vscode.workspace.openTextDocument;
  const originalShowTextDocument = vscode.window.showTextDocument;
  const originalShowWarningMessage = vscode.window.showWarningMessage;
  let editor: vscode.TextEditor;
  let service: DashboardUnsyncedService;
  let openTicketEditorCalls: number;
  let syncAttempts: number;
  let openedUris: string[];
  let errors: string[];
  let warningChoices: string[];
  let registeredEditor: vscode.TextEditor | undefined;
  let remoteReadCalls: number;
  let remoteMutationCalls: number;

  const conflictContext = (): ConflictContext => ({
    connectionScope: scope,
    ticketId,
    baseSubject: "Base",
    baseDescription: "Base description",
    localSubject: "Local",
    localDescription: "Local description",
    remoteSubject: "Remote",
    remoteDescription: "Remote description",
    remoteMetadata: { tracker: "", priority: "", status: "", due_date: "" },
    remoteUpdatedAt: "2026-09-22T00:00:00Z",
  });

  const registerEditor = (): void => {
    registeredEditor = editor;
    registerTicketEditor(ticketId, editor, "primary", "ticket", 4, scope);
  };

  setup(async () => {
    clearRegistry();
    clearConflictContext(ticketId, scope);
    initializeOfflineSyncStore(createTestMemento(), scope);
    editor = createEditorStub(vscode.Uri.parse(uri), "Local");
    registeredEditor = undefined;
    openTicketEditorCalls = 0;
    syncAttempts = 0;
    openedUris = [];
    errors = [];
    warningChoices = [];
    remoteReadCalls = 0;
    remoteMutationCalls = 0;
    registerConflictContext(conflictContext());

    const engine = createSyncEngine();
    engine.syncOne = async () => {
      syncAttempts++;
      remoteMutationCalls++;
      return { kind: "completed", ticketId };
    };
    service = new DashboardUnsyncedService({
      context: {
        store: new DashboardStateStore(),
        notifySuccess: () => undefined,
        notifyError: (_requestId, message) => { errors.push(message); },
        notifyToast: () => undefined,
        notifyOperationStarted: () => undefined,
        onTicketsRefreshed: () => undefined,
      },
      refreshTicketPresentation: () => undefined,
      loadComments: async () => undefined,
      openTicketEditor: async (requestedTicketId) => {
        assert.strictEqual(requestedTicketId, ticketId);
        openTicketEditorCalls++;
        registerEditor();
      },
      getIssueDetail: async (requestedTicketId) => {
        remoteReadCalls++;
        assert.strictEqual(requestedTicketId, ticketId);
        return {
          ticket: {
            id: ticketId,
            subject: "Current remote subject",
            description: "Current remote description",
            projectId: 1,
            updatedAt: "2026-09-23T01:00:00Z",
          },
          comments: [],
        };
      },
      syncEngine: engine,
    });

    vscode.workspace.openTextDocument = (async (documentUri: vscode.Uri) => {
      openedUris.push(documentUri.toString());
      return editor.document;
    }) as unknown as typeof vscode.workspace.openTextDocument;
    vscode.window.showTextDocument = (async (document: vscode.TextDocument) => {
      assert.strictEqual(document, editor.document);
      return editor;
    }) as unknown as typeof vscode.window.showTextDocument;
    vscode.window.showWarningMessage = (async (...args: unknown[]) => {
      warningChoices = args.slice(2).filter((value): value is string => typeof value === "string");
      return undefined;
    }) as unknown as typeof vscode.window.showWarningMessage;
  });

  teardown(() => {
    vscode.workspace.openTextDocument = originalOpenTextDocument;
    vscode.window.showTextDocument = originalShowTextDocument;
    vscode.window.showWarningMessage = originalShowWarningMessage;
    clearConflictContext(ticketId, scope);
    clearRegistry();
  });

  test("既に開いている editor はそのまま既存の native conflict resolver に渡す", async () => {
    registerEditor();
    await service.handleReviewConflict("review", ticketId);

    assert.strictEqual(openTicketEditorCalls, 0);
    assert.deepStrictEqual(openedUris, [uri]);
    assert.ok(warningChoices.includes("Local Priority"));
    assert.ok(warningChoices.includes("Remote Priority"));
    assert.ok(warningChoices.includes("Merge Changes"));
    assert.strictEqual(syncAttempts, 0);
  });

  test("editor がない場合は開いてから既存 resolver を呼び、再同期しない", async () => {
    await service.handleReviewConflict("review", ticketId);

    assert.strictEqual(openTicketEditorCalls, 1);
    assert.ok(registeredEditor);
    assert.deepStrictEqual(openedUris, [uri]);
    assert.ok(warningChoices.includes("Local Priority"));
    assert.strictEqual(syncAttempts, 0);
  });

  test("extension restart 後は保存済み operation と Redmine read から conflict context を再構築する", async () => {
    clearConflictContext(ticketId, scope);
    await addOfflineTicketUpdateAsync(ticketId, {
      ticketId,
      baseSubject: "Base",
      baseDescription: "Base description",
      baseMetadata: { tracker: "", priority: "", status: "", due_date: "" },
      subject: "Local after restart",
      description: "Local description after restart",
      metadata: { tracker: "Bug", priority: "Normal", status: "Open", due_date: "" },
      operationId: "restart-ticket-operation",
      connectionScope: scope,
      revision: 2,
      intentRevision: 2,
      attemptGeneration: 3,
    }, scope);

    await service.handleReviewConflict("review-restart", ticketId);

    assert.strictEqual(remoteReadCalls, 1);
    assert.strictEqual(remoteMutationCalls, 0);
    assert.strictEqual(syncAttempts, 0);
    assert.strictEqual(openTicketEditorCalls, 1);
    assert.ok(warningChoices.includes("Local Priority"));
    assert.ok(warningChoices.includes("Remote Priority"));
  });

  test("別 connection scope の conflict context は開かず拒否する", async () => {
    clearConflictContext(ticketId, scope);
    registerConflictContext({ ...conflictContext(), connectionScope: "https://other.example/" });
    await service.handleReviewConflict("review", ticketId);

    assert.strictEqual(openTicketEditorCalls, 0);
    assert.deepStrictEqual(openedUris, []);
    assert.deepStrictEqual(warningChoices, []);
    assert.strictEqual(syncAttempts, 0);
    assert.strictEqual(errors.length, 1);
  });

  test("保存済み conflict context の queue revision が変わったら resolver を開かない", async () => {
    await addOfflineTicketUpdateAsync(ticketId, {
      ticketId,
      baseSubject: "Base",
      baseDescription: "Base description",
      baseMetadata: { tracker: "", priority: "", status: "", due_date: "" },
      subject: "Local",
      description: "Local description",
      metadata: { tracker: "", priority: "", status: "", due_date: "" },
      operationId: "ticket:72",
      connectionScope: scope,
      revision: 2,
      intentRevision: 2,
    }, scope);
    const queue = getOfflineSyncQueue(scope);
    const originalOperation = queue.tickets.get(ticketId);
    assert.ok(originalOperation);
    registerConflictContext(conflictContext(), originalOperation);
    const changed = new Map(queue.tickets);
    changed.set(ticketId, { ...originalOperation, revision: 3, intentRevision: 3, content: "new revision" });
    await replaceOfflineSyncQueueAsync({ ...queue, tickets: changed }, scope);

    await service.handleReviewConflict("review", ticketId);

    assert.strictEqual(openTicketEditorCalls, 0);
    assert.deepStrictEqual(warningChoices, []);
    assert.strictEqual(syncAttempts, 0);
    assert.strictEqual(errors.length, 1);
  });

  test("resolver を開いている間に queue revision が変われば stale resolution を拒否する", async () => {
    await addOfflineTicketUpdateAsync(ticketId, {
      ticketId,
      baseSubject: "Base",
      baseDescription: "Base description",
      baseMetadata: { tracker: "", priority: "", status: "", due_date: "" },
      subject: "Local",
      description: "Local description",
      metadata: { tracker: "", priority: "", status: "", due_date: "" },
      operationId: "ticket:72",
      connectionScope: scope,
      revision: 2,
      intentRevision: 2,
    }, scope);
    const originalOperation = getOfflineSyncQueue(scope).tickets.get(ticketId);
    assert.ok(originalOperation);
    registerConflictContext(conflictContext(), originalOperation);
    registerEditor();

    let chooseRemote!: () => void;
    vscode.window.showWarningMessage = (() => new Promise<string>((resolve) => {
      chooseRemote = () => resolve("Remote Priority");
    })) as typeof vscode.window.showWarningMessage;
    const review = service.handleReviewConflict("review", ticketId);
    await Promise.resolve();
    await Promise.resolve();
    const queue = getOfflineSyncQueue(scope);
    const current = queue.tickets.get(ticketId);
    assert.ok(current);
    const changed = new Map(queue.tickets);
    changed.set(ticketId, { ...current, revision: 3, intentRevision: 3, content: "new revision" });
    await replaceOfflineSyncQueueAsync({ ...queue, tickets: changed }, scope);
    chooseRemote();
    await review;

    assert.strictEqual(syncAttempts, 0);
    assert.strictEqual(errors.length, 1);
    assert.strictEqual(getOfflineSyncQueue(scope).tickets.get(ticketId)?.revision, 3);
  });

  test("resolver を開いている間に attempt generation が変われば stale resolution を拒否する", async () => {
    await addOfflineTicketUpdateAsync(ticketId, {
      ticketId,
      baseSubject: "Base",
      baseDescription: "Base description",
      baseMetadata: { tracker: "", priority: "", status: "", due_date: "" },
      subject: "Local",
      description: "Local description",
      metadata: { tracker: "", priority: "", status: "", due_date: "" },
      operationId: "ticket:72",
      connectionScope: scope,
      revision: 2,
      intentRevision: 2,
      attemptGeneration: 3,
    }, scope);
    const originalOperation = getOfflineSyncQueue(scope).tickets.get(ticketId);
    assert.ok(originalOperation);
    registerConflictContext(conflictContext(), originalOperation);
    registerEditor();

    let chooseRemote!: () => void;
    vscode.window.showWarningMessage = (() => new Promise<string>((resolve) => {
      chooseRemote = () => resolve("Remote Priority");
    })) as typeof vscode.window.showWarningMessage;
    const review = service.handleReviewConflict("review-stale-attempt", ticketId);
    await Promise.resolve();
    const queue = getOfflineSyncQueue(scope);
    const current = queue.tickets.get(ticketId);
    assert.ok(current);
    const changed = new Map(queue.tickets);
    changed.set(ticketId, { ...current, attemptGeneration: 4 });
    await replaceOfflineSyncQueueAsync({ ...queue, tickets: changed }, scope);
    chooseRemote();
    await review;

    assert.strictEqual(syncAttempts, 0);
    assert.strictEqual(errors.length, 1);
    assert.strictEqual(getOfflineSyncQueue(scope).tickets.get(ticketId)?.attemptGeneration, 4);
  });

  test("専用 request は有効な ticketId を検証し、不正な ID を拒否する", () => {
    const valid = validateDashboardMessage({ type: "ticket.reviewConflict", requestId: "r1", ticketId });
    const invalid = validateDashboardMessage({ type: "ticket.reviewConflict", requestId: "r2", ticketId: 0 });
    assert.strictEqual(valid.ok, true);
    assert.strictEqual(invalid.ok, false);
  });
});
