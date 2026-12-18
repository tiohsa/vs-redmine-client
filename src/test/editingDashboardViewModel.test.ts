import * as assert from "assert";
import * as vscode from "vscode";
import { buildEditingDashboardItems } from "../layers/extension-host/features/dashboard";
import { setCommentDraft, clearCommentDrafts } from "../layers/extension-host/features/ticket-workspace";
import { clearCommentEdits, initializeCommentEdit, setCommentEditingState, updateCommentEdit } from "../layers/extension-host/features/ticket-workspace";
import {
  addOfflineCommentUpdateAsync,
  addOfflineNewTicketAsync,
  addOfflineTicketUpdateAsync,
  clearOfflineSyncQueueAsync,
  initializeOfflineSyncStore,
} from "../layers/extension-host/features/sync-core";
import {
  clearTicketDrafts,
  initializeDraftStore,
  initializeTicketDraft,
  markDraftStatus,
  setTicketDraftContent,
} from "../layers/extension-host/features/sync-core";
import { clearTicketSummaries, setTicketSummary } from "../layers/extension-host/features/ticket-workspace";
import { createInMemoryDraftStorage } from "../layers/extension-host/features/sync-core";
import { getCurrentConnectionScope } from "../layers/extension-host/features/connection";
import { createTestMemento } from "./helpers/vscodeMemento";

suite("editingDashboardViewModel", () => {
  const baseMeta = { tracker: "Bug", priority: "Normal", status: "New", due_date: "" };

  setup(async () => {
    const scope = getCurrentConnectionScope();
    initializeOfflineSyncStore(createTestMemento(), scope);
    initializeDraftStore(createInMemoryDraftStorage(), scope);
    await clearOfflineSyncQueueAsync(scope);
    clearTicketDrafts(scope);
    clearCommentDrafts();
    clearCommentEdits();
    clearTicketSummaries();
  });

  teardown(async () => {
    const scope = getCurrentConnectionScope();
    await clearOfflineSyncQueueAsync(scope);
    clearTicketDrafts(scope);
    clearCommentDrafts();
    clearCommentEdits();
    clearTicketSummaries();
  });

  test("既存チケット(Dirty)・新規下書き(#NEW)・既存コメント編集・新規コメント下書きを種別付きで収集する", async () => {
    const scope = getCurrentConnectionScope();
    // 既存チケット Dirty
    initializeTicketDraft(10, "Old subject", "desc", baseMeta, undefined, scope);
    setTicketDraftContent(10, { subject: "Edited subject", description: "desc", metadata: baseMeta }, scope);
    markDraftStatus(10, "Dirty", scope);

    // 同期済みチケットは対象外
    initializeTicketDraft(11, "Synced subject", "desc", baseMeta, undefined, scope);
    markDraftStatus(11, "Synced", scope);

    // 新規チケット下書き (#NEW)
    await addOfflineNewTicketAsync(
      {
        content: "---\nmode: ticket-create\ntracker: Bug\npriority: Normal\nstatus: New\n---\n\n# Brand new draft\n",
        projectId: 99,
        documentUri: "untitled:draft-1.md",
      },
      scope,
    );

    // 既存コメント編集
    setTicketSummary(20, "Ticket 20");
    initializeCommentEdit(50, 20, "original body", undefined, scope);
    updateCommentEdit(50, "updated comment body", scope);
    setCommentEditingState(20, 50, true, "updated comment body", scope);

    // 新規コメント下書き
    setTicketSummary(30, "Ticket 30");
    setCommentDraft(30, "new comment draft body", scope);

    const items = buildEditingDashboardItems();
    assert.deepStrictEqual(
      items.map((item) => ({ kind: item.kind, id: item.id, syncState: item.syncState })),
      [
        { kind: "newTicket", id: items[0].id, syncState: "Draft" },
        { kind: "ticket", id: "ticket:10", syncState: "Dirty" },
        { kind: "comment", id: "comment:20:50", syncState: "Dirty" },
        { kind: "comment", id: "comment-draft:30:stored", syncState: "Draft" },
      ],
    );
    assert.strictEqual(items[0].label, "#NEW Brand new draft");
    assert.strictEqual(items[0].ticketId, undefined);
    assert.strictEqual(items[1].label, "#10 Edited subject");
    assert.strictEqual(items[2].label, `#20 ${vscode.l10n.t("Comment #{0} update", 50)}`);
    assert.strictEqual(items[3].label, `#30 ${vscode.l10n.t("New comment")}`);
  });

  test("キュー待機のみのチケット・コメントおよび別 connectionScope の編集中項目は除外する", async () => {
    const scope = getCurrentConnectionScope();
    // キュー待機のみ（Dirty でない）の既存チケット
    initializeTicketDraft(40, "Queued subject", "desc", baseMeta, undefined, scope);
    setTicketDraftContent(40, { subject: "Queued subject", description: "desc", metadata: baseMeta }, scope);
    await addOfflineTicketUpdateAsync(
      40,
      {
        ticketId: 40,
        baseSubject: "Queued subject",
        baseDescription: "desc",
        baseMetadata: baseMeta,
        subject: "Queued subject",
        description: "desc",
        metadata: baseMeta,
        documentUri: "file:///tmp/t40.md",
      },
      scope,
    );
    markDraftStatus(40, "Queued", scope);

    // キュー内容と一致するコメント（編集中ではない）
    await addOfflineCommentUpdateAsync(
      {
        ticketId: 41,
        commentId: 60,
        body: "same body",
        documentUri: "file:///tmp/c60.md",
        sourceNotesHash: "sha256:abc",
      },
      scope,
    );
    setCommentEditingState(41, 60, true, "same body", scope);

    // 別 connectionScope の編集中項目
    setCommentEditingState(99, 99, true, "other scope edit", "https://other.example/");
    setCommentDraft(98, "other scope draft", "https://other.example/");

    const items = buildEditingDashboardItems();
    assert.deepStrictEqual(items, []);
  });
});
