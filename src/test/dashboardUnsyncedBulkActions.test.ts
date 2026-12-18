import * as assert from "node:assert/strict";
import * as vscode from "vscode";
import { createSyncEngine } from "../layers/extension-host/features/sync-core";
import { getCurrentConnectionScope } from "../layers/extension-host/features/connection";
import { DashboardStateStore } from "../layers/extension-host/features/dashboard";
import type { DashboardUnsyncedKey } from "../contracts/dashboardProtocol";
import { DashboardUnsyncedService } from "../layers/extension-host/features/dashboard";
import {
  addOfflineCommentUpdateAsync,
  addOfflineNewTicketAsync,
  addOfflineTicketUpdateAsync,
  clearOfflineSyncQueueAsync,
  getOfflineSyncQueue,
  initializeOfflineSyncStore,
  mutateOfflineSyncQueueAsync,
} from "../layers/extension-host/features/sync-core";
import { clearCommentDraft, setCommentDraft } from "../layers/extension-host/features/ticket-workspace";
import { clearTicketDraft, initializeTicketDraft, markDraftStatus, setTicketDraftContent } from "../layers/extension-host/features/sync-core";
import { buildTicketEditorContent } from "../layers/extension-host/features/sync-core";
import { withConfiguration } from "./helpers/configuration";
import { buildIssueMetadataFixture } from "./helpers/ticketMetadataFixtures";
import { createTestMemento } from "./helpers/vscodeMemento";

const metadata = buildIssueMetadataFixture();

function createBulkFixture(syncOneImpl?: ReturnType<typeof createSyncEngine>["syncOne"]) {
  const store = new DashboardStateStore();
  const notices: Array<{ message: string; level?: string }> = [];
  const engine = createSyncEngine();
  if (syncOneImpl) {
    engine.syncOne = syncOneImpl;
  }
  const service = new DashboardUnsyncedService({
    context: {
      store,
      notifyOperationStarted: () => undefined,
      notifySuccess: (_id, message, level) => { notices.push({ message, level }); },
      notifyError: (_id, message) => { notices.push({ message, level: "error" }); },
      notifyToast: () => undefined,
      onTicketsRefreshed: () => undefined,
    },
    syncEngine: engine,
    refreshTicketPresentation: () => undefined,
    loadComments: async () => undefined,
  });
  return { store, notices, engine, service };
}

suite("Unsynced 一括操作（選択同期・選択破棄）", () => {
  const originalWarning = vscode.window.showWarningMessage;

  setup(() => initializeOfflineSyncStore(createTestMemento()));
  teardown(() => {
    vscode.window.showWarningMessage = originalWarning;
  });

  test("選択同期は選択したキュー項目のみ同期し、未選択と commit_unknown を残す", async () => {
    await withConfiguration("baseUrl", "https://bulk-sync.invalid/", async () => {
      const scope = getCurrentConnectionScope();
      const syncedKeys: DashboardUnsyncedKey[] = [];
      const { service, notices } = createBulkFixture(async (key) => {
        syncedKeys.push(key);
        return { kind: "completed", ticketId: key.kind === "ticket" ? key.ticketId : 1 };
      });
      await addOfflineTicketUpdateAsync(101, {
        ticketId: 101, subject: "T101", description: "D101",
        baseSubject: "B101", baseDescription: "B101", baseMetadata: metadata, metadata,
      }, scope);
      await addOfflineTicketUpdateAsync(102, {
        ticketId: 102, subject: "T102", description: "D102",
        baseSubject: "B102", baseDescription: "B102", baseMetadata: metadata, metadata,
      }, scope);
      const q3 = await addOfflineNewTicketAsync({
        content: buildTicketEditorContent({
          subject: "Unknown new", description: "D", metadata,
          controlFields: { mode: "new-ticket", issue_id: null, project_id: 1 },
        }),
        projectId: 1,
        documentUri: "file:///tmp/bulk-unknown.md",
      }, scope);
      await mutateOfflineSyncQueueAsync(scope, (queue) => {
        const target = queue.newTickets.find((entry) => entry.queueId === q3.queueId);
        if (target) { target.phase = "commit_unknown"; }
        return { commit: true, result: undefined };
      });

      try {
        await service.handleSyncSelected("bulk-sync-1", [
          { kind: "ticket", ticketId: 101 },
          { kind: "newTicket", queueId: q3.queueId },
        ]);

        assert.deepStrictEqual(syncedKeys, [{ kind: "ticket", ticketId: 101 }]);
        assert.strictEqual(getOfflineSyncQueue(scope).tickets.has(102), true);
        assert.strictEqual(getOfflineSyncQueue(scope).newTickets.length, 1);
        assert.match(notices.at(-1)?.message ?? "", /Synced: 1.*Skipped: 1|同期済み: 1.*スキップ: 1/);
      } finally {
        await clearOfflineSyncQueueAsync(scope);
      }
    });
  });

  test("選択破棄は接続先・件数確認モーダルを1回表示し、キャンセル時は全件保持する", async () => {
    await withConfiguration("baseUrl", "https://bulk-discard-cancel.invalid/", async () => {
      const scope = getCurrentConnectionScope();
      const { service, store, notices } = createBulkFixture();
      await addOfflineTicketUpdateAsync(201, {
        ticketId: 201, subject: "T201", description: "D201",
        baseSubject: "B201", baseDescription: "B201", baseMetadata: metadata, metadata,
      }, scope);
      setCommentDraft(202, "draft comment", scope);
      service.refreshUnsynced();
      const pendingId = store.getState().unsynced.localChanges?.[0]?.id;
      assert.ok(pendingId);

      const modals: string[] = [];
      vscode.window.showWarningMessage = (async (message: string, options?: vscode.MessageOptions) => {
        modals.push(`${message}\n${options?.detail ?? ""}`);
        return undefined;
      }) as typeof originalWarning;

      try {
        await service.handleDiscardSelected("bulk-cancel", [{ kind: "ticket", ticketId: 201 }], [pendingId]);
        assert.strictEqual(modals.length, 1);
        assert.ok(modals[0].includes(scope));
        assert.ok(modals[0].includes("2"));
        assert.strictEqual(getOfflineSyncQueue(scope).tickets.has(201), true);
        assert.strictEqual(notices.at(-1)?.level, "info");
      } finally {
        clearCommentDraft(202, scope);
        await clearOfflineSyncQueueAsync(scope);
      }
    });
  });

  test("選択破棄はキュー項目とローカル下書きを同時に破棄し、commit_unknown を保護する", async () => {
    await withConfiguration("baseUrl", "https://bulk-discard-apply.invalid/", async () => {
      const scope = getCurrentConnectionScope();
      const { service, store, notices } = createBulkFixture();
      await addOfflineTicketUpdateAsync(301, {
        ticketId: 301, subject: "T301", description: "D301",
        baseSubject: "B301", baseDescription: "B301", baseMetadata: metadata, metadata,
      }, scope);
      await addOfflineCommentUpdateAsync({ ticketId: 302, body: "protected comment" }, scope);
      const protectedComment = getOfflineSyncQueue(scope).comments[0];
      await mutateOfflineSyncQueueAsync(scope, (queue) => {
        const target = queue.comments.find((entry) => entry.operationId === protectedComment.operationId);
        if (target) { target.phase = "commit_unknown"; }
        return { commit: true, result: undefined };
      });
      initializeTicketDraft(303, "server", "base", metadata, undefined, scope);
      setTicketDraftContent(303, { subject: "edited draft", description: "", metadata }, scope);
      markDraftStatus(303, "Dirty", scope);
      service.refreshUnsynced();
      const draftRow = store.getState().unsynced.localChanges?.find((row) => row.detail.includes("#303"));
      assert.ok(draftRow?.canDiscard);

      vscode.window.showWarningMessage = (async (_msg: string, _opts?: vscode.MessageOptions, confirm?: string) =>
        confirm) as typeof originalWarning;

      try {
        await service.handleDiscardSelected(
          "bulk-apply",
          [
            { kind: "ticket", ticketId: 301 },
            { kind: "comment", ticketId: 302, operationId: protectedComment.operationId },
          ],
          [draftRow.id],
        );

        assert.strictEqual(getOfflineSyncQueue(scope).tickets.has(301), false);
        assert.strictEqual(getOfflineSyncQueue(scope).comments.length, 1);
        assert.strictEqual(store.getState().unsynced.localChanges?.some((row) => row.id === draftRow.id), false);
        assert.strictEqual(notices.at(-1)?.level, "warning");
        assert.match(notices.at(-1)?.message ?? "", /Discarded 2.*skipped 1|2 件を破棄.*1 件をスキップ/);
      } finally {
        clearTicketDraft(303, scope);
        await clearOfflineSyncQueueAsync(scope);
      }
    });
  });

  test("選択破棄の確認後に接続先が変化した場合は破棄を中止する", async () => {
    await withConfiguration("baseUrl", "https://bulk-scope-before.invalid/", async () => {
      const beforeScope = getCurrentConnectionScope();
      const { service, store, notices } = createBulkFixture();
      await addOfflineTicketUpdateAsync(401, {
        ticketId: 401, subject: "T401", description: "D401",
        baseSubject: "B401", baseDescription: "B401", baseMetadata: metadata, metadata,
      }, beforeScope);
      service.refreshUnsynced();

      vscode.window.showWarningMessage = (async (_msg: string, _opts?: vscode.MessageOptions, confirm?: string) => {
        store.update({ connectionGeneration: store.getState().connectionGeneration + 1 });
        return confirm;
      }) as typeof originalWarning;

      try {
        await service.handleDiscardSelected("bulk-scope", [{ kind: "ticket", ticketId: 401 }], []);
        assert.strictEqual(getOfflineSyncQueue(beforeScope).tickets.has(401), true);
        assert.strictEqual(notices.at(-1)?.level, "error");
        assert.match(notices.at(-1)?.message ?? "", /Nothing was discarded|何も破棄されていません/);
      } finally {
        await clearOfflineSyncQueueAsync(beforeScope);
      }
    });
  });

  test("選択破棄の確認モーダル中に更新されたキュー項目は stale としてスキップされ保持される", async () => {
    await withConfiguration("baseUrl", "https://bulk-stale-modal.invalid/", async () => {
      const scope = getCurrentConnectionScope();
      const { service, notices } = createBulkFixture();
      await addOfflineTicketUpdateAsync(501, {
        ticketId: 501, subject: "Initial", description: "D501",
        baseSubject: "B501", baseDescription: "B501", baseMetadata: metadata, metadata,
      }, scope);
      await addOfflineTicketUpdateAsync(502, {
        ticketId: 502, subject: "Stable", description: "D502",
        baseSubject: "B502", baseDescription: "B502", baseMetadata: metadata, metadata,
      }, scope);

      vscode.window.showWarningMessage = (async (_msg: string, _opts?: vscode.MessageOptions, confirm?: string) => {
        await addOfflineTicketUpdateAsync(501, {
          ticketId: 501, subject: "Edited while modal open", description: "D501-new",
          baseSubject: "B501", baseDescription: "B501", baseMetadata: metadata, metadata,
        }, scope);
        return confirm;
      }) as typeof originalWarning;

      try {
        await service.handleDiscardSelected(
          "bulk-stale",
          [{ kind: "ticket", ticketId: 501 }, { kind: "ticket", ticketId: 502 }],
          [],
        );

        assert.strictEqual(getOfflineSyncQueue(scope).tickets.get(501)?.subject, "Edited while modal open");
        assert.strictEqual(getOfflineSyncQueue(scope).tickets.has(502), false);
        assert.strictEqual(notices.at(-1)?.level, "warning");
        assert.match(notices.at(-1)?.message ?? "", /Discarded 1.*skipped 1|1 件を破棄.*1 件をスキップ/);
      } finally {
        await clearOfflineSyncQueueAsync(scope);
      }
    });
  });
});
