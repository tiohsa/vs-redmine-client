import * as assert from "assert";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import {
  beginFreshTicketEdit,
  buildTicketEditorContent,
  getOfflineSyncQueue,
  getTicketEditAuthorization,
  initializeTicketDraft,
  markDraftStatus,
  metadataFromTicket,
  registerTicketEditor,
  updateTicketDraftStatusFromDocument,
} from "../../layers/extension-host/features/sync-core";
import { captureDialogs, chooseConfirmation, openLiveDashboard } from "./dashboardHarness";
import { liveTest, type LiveFixture } from "./liveFixture";

type Dashboard = Awaited<ReturnType<typeof openLiveDashboard>>;

const withTicketsDashboard = async (
  live: LiveFixture,
  run: (dashboard: Dashboard) => Promise<void>,
): Promise<void> => {
  const dashboard = await openLiveDashboard(live);
  try {
    await dashboard.dom("#tab-tickets");
    await dashboard.dom("#project-select-trigger");
    await dashboard.dom(`[role="option"][data-project-id="${live.projectId}"]`);
    await dashboard.waitFor(
      () => dashboard.store.getState().selectedProject?.id === live.projectId &&
        !dashboard.store.getState().loading.tickets,
      "fixture project loaded",
    );
    await run(dashboard);
  } finally {
    dashboard.dispose();
  }
};

liveTest("LIVE-S01", "未同期変更や子チケットの未同期変更があるチケット削除を保護しDELETEを送らない", async (live) => {
  const parentId = await live.createIssue({ subject: "LIVE-S01 parent" });
  const { issue: child } = await live.request<{ issue: { id: number } }>({
    method: "POST",
    path: "/issues.json",
    body: {
      issue: {
        project_id: live.projectId,
        subject: "LIVE-S01 child",
        parent_issue_id: parentId,
      },
    },
  });
  await live.queueTicket(child.id, { subject: "LIVE-S01 unsynced child edit" });

  const originalQuickPick = vscode.window.showQuickPick;
  const quickPickCalls: string[] = [];
  vscode.window.showQuickPick = async (_items: unknown, options?: { title?: string }) => {
    quickPickCalls.push(options?.title ?? "review");
    return undefined;
  };
  const dialogs = captureDialogs(vscode.l10n.t("Delete"));
  try {
    await withTicketsDashboard(live, async (dashboard) => {
      await dashboard.waitFor(
        () => dashboard.store.getState().tickets.some((ticket) => ticket.id === parentId),
        "parent ticket listed",
      );
      const before = live.proxy.hits().length;
      await dashboard.dom(`.ticket-row[data-id="${parentId}"] [data-ticket-action="delete"]`);
      await dashboard.waitFor(() => quickPickCalls.length >= 1, "blocked deletion review quick pick shown");
      const traces = live.proxy.hits().slice(before);
      assert.strictEqual(
        traces.filter((hit) => hit.method === "DELETE" && hit.path === `/issues/${parentId}.json`).length,
        0,
        "DELETE must not be sent when descendant has unsynced changes",
      );
    });
  } finally {
    vscode.window.showQuickPick = originalQuickPick;
    dialogs.dispose();
  }
  const remoteParent = await live.readIssue(parentId);
  assert.strictEqual(remoteParent.ticket.id, parentId);
});

liveTest("LIVE-S02", "未同期編集のあるコメント削除を拒否しキャンセル時はPUTを送らない", async (live) => {
  const issueId = await live.createIssue({ subject: "LIVE-S02 comment safety" });
  await live.request({
    method: "PUT",
    path: `/issues/${issueId}.json`,
    body: { issue: { notes: "LIVE-S02 original comment" } },
  });
  const remote = await live.readIssue(issueId);
  const targetComment = remote.comments.find((comment) => comment.body === "LIVE-S02 original comment");
  assert.ok(targetComment);

  const cancel = captureDialogs();
  try {
    await withTicketsDashboard(live, async (dashboard) => {
      await dashboard.waitFor(
        () => dashboard.store.getState().tickets.some((ticket) => ticket.id === issueId),
        "issue listed",
      );
      await dashboard.dom(`.ticket-row[data-id="${issueId}"]`);
      await dashboard.waitFor(
        () => dashboard.store.getState().comments.items.some((item) => item.id === targetComment.id),
        "comment loaded",
      );
      const before = live.proxy.hits().length;
      await dashboard.dom(`[data-comment-action="delete"][data-ticket="${issueId}"][data-comment-id="${targetComment.id}"]`);
      await dashboard.waitFor(() => cancel.warnings.length >= 1, "comment delete confirmation shown");
      assert.strictEqual(
        live.proxy.hits().slice(before).filter((hit) => hit.method === "PUT" && hit.path === `/journals/${targetComment.id}.json`).length,
        0,
        "cancel must not send PUT to journal",
      );
    });
  } finally {
    cancel.dispose();
  }
  assert.strictEqual(
    (await live.readIssue(issueId)).comments.find((comment) => comment.id === targetComment.id)?.body,
    "LIVE-S02 original comment",
  );
});

liveTest("LIVE-S03", "Unsyncedタブの複数選択で選択同期と選択破棄を実行し非選択項目を保持する", async (live) => {
  const firstId = await live.createIssue({ subject: "LIVE-S03 first initial" });
  const secondId = await live.createIssue({ subject: "LIVE-S03 second initial" });
  const thirdId = await live.createIssue({ subject: "LIVE-S03 third initial" });

  await live.queueTicket(firstId, { subject: "LIVE-S03 first synced" });
  await live.queueTicket(secondId, { subject: "LIVE-S03 second synced" });
  await live.queueTicket(thirdId, { subject: "LIVE-S03 third kept" });

  const ui = await openLiveDashboard(live);
  try {
    await ui.waitFor(() => ui.store.getState().unsynced.items.length === 3, "three queued items");
    await ui.dom(`[data-select-queue-key*='"ticketId":${firstId}']`);
    await ui.dom(`[data-select-queue-key*='"ticketId":${secondId}']`);
    const { result: syncResult } = await ui.click("#sync-selected-btn");
    assert.strictEqual(syncResult.type, "operation.success");

    assert.strictEqual((await live.readIssue(firstId)).ticket.subject, "LIVE-S03 first synced");
    assert.strictEqual((await live.readIssue(secondId)).ticket.subject, "LIVE-S03 second synced");
    assert.strictEqual((await live.readIssue(thirdId)).ticket.subject, "LIVE-S03 third initial");
    assert.strictEqual(getOfflineSyncQueue(live.scope).tickets.has(thirdId), true);

    const confirmDiscard = chooseConfirmation(vscode.l10n.t("Discard {0} selected", 1));
    try {
      await ui.dom(`[data-select-queue-key*='"ticketId":${thirdId}']`);
      const beforeHits = live.proxy.hits().length;
      const { result: discardResult } = await ui.click("#discard-selected-btn");
      assert.strictEqual(discardResult.type, "operation.success");
      assert.strictEqual(
        live.proxy.hits().slice(beforeHits).filter((hit) => hit.method === "PUT").length,
        0,
        "discard must not send PUT",
      );
      assert.strictEqual(getOfflineSyncQueue(live.scope).tickets.size, 0);
      assert.strictEqual((await live.readIssue(thirdId)).ticket.subject, "LIVE-S03 third initial");
    } finally {
      confirmDiscard.dispose();
    }
  } finally {
    ui.dispose();
  }
});

liveTest("LIVE-S04", "Unsyncedから読み取り専用ローカル下書きのみを破棄しキューとremoteを保持する", async (live) => {
  const draftIssueId = await live.createIssue({ subject: "LIVE-S04 draft remote" });
  const queuedIssueId = await live.createIssue({ subject: "LIVE-S04 queued remote" });
  await live.queueTicket(queuedIssueId, { subject: "LIVE-S04 queued edit" });

  const initial = await live.readIssue(draftIssueId);
  const content = buildTicketEditorContent({
    subject: "LIVE-S04 unsaved draft",
    description: "Read-only draft content",
    metadata: metadataFromTicket(initial.ticket),
    controlFields: { mode: "ticket-update", issue_id: draftIssueId, project_id: live.projectId },
  });
  const uri = vscode.Uri.file(path.join(live.directory, `redmine-client-ticket-${draftIssueId}.md`));
  fs.mkdirSync(path.dirname(uri.fsPath), { recursive: true });
  fs.writeFileSync(uri.fsPath, content, "utf8");
  const document = await vscode.workspace.openTextDocument(uri);
  const editor = await vscode.window.showTextDocument(document, { preview: false });
  registerTicketEditor(draftIssueId, editor, "primary", "ticket", live.projectId, live.scope);
  initializeTicketDraft(
    draftIssueId,
    initial.ticket.subject,
    initial.ticket.description ?? "",
    metadataFromTicket(initial.ticket),
    initial.ticket.updatedAt,
    live.scope,
    live.projectId,
  );
  markDraftStatus(draftIssueId, "Dirty", live.scope);
  updateTicketDraftStatusFromDocument(editor.document);

  const ui = await openLiveDashboard(live);
  const confirm = chooseConfirmation(vscode.l10n.t("Discard draft"));
  try {
    ui.controller.refreshUnsyncedPresentation();
    await ui.waitFor(
      () => (ui.store.getState().unsynced.localChanges?.length ?? 0) >= 1,
      "pending draft listed",
    );
    const discardButtons = await ui.read("#unsynced-list [data-discard-pending-id]");
    assert.ok(discardButtons.length >= 1, "discard button must be visible for read-only draft");
    const { result } = await ui.click("#unsynced-list [data-discard-pending-id]");
    assert.strictEqual(result.type, "operation.success");
    assert.strictEqual(getOfflineSyncQueue(live.scope).tickets.has(queuedIssueId), true);
    assert.strictEqual((await live.readIssue(draftIssueId)).ticket.subject, "LIVE-S04 draft remote");
  } finally {
    confirm.dispose();
    ui.dispose();
  }
});

liveTest("LIVE-S05", "新規作成403拒否は自動再送せず明示再同期で凍結リクエストから作成する", async (live) => {
  const subject = `LIVE-S05 forbidden create ${Date.now()}`;
  const key = await live.queueNewTicket({ subject, metadata: { ...live.metadata } });
  live.proxy.arm({ method: "POST", path: "/issues.json", mode: "status_before", status: 403 });

  const ui = await openLiveDashboard(live);
  const dialogs = captureDialogs();
  try {
    const first = await ui.click("[data-sync-key]");
    assert.notStrictEqual(first.result.type, "operation.success");
    assert.match(`${first.snapshot.feedback} ${dialogs.errors.join(" ")}`, /403/);

    const beforeBatch = live.proxy.hits().length;
    const batch = await ui.click("#sync-all-btn");
    assert.strictEqual(
      live.proxy.hits().slice(beforeBatch).filter((hit) => hit.method === "POST" && hit.path === "/issues.json").length,
      0,
      "batch sync must not auto-retry 403 rejected ticket creation",
    );
    assert.ok(batch.result.type === "operation.error" || batch.result.type === "operation.success");

    const beforeRetry = live.proxy.hits().length;
    const retryDialog = chooseConfirmation(vscode.l10n.t("Retry sync"));
    let retry;
    try {
      retry = await ui.click("[data-sync-key]");
    } finally {
      retryDialog.dispose();
    }
    assert.strictEqual(retry.result.type, "operation.success", JSON.stringify(retry.result));
    assert.notStrictEqual(retry.result.level, "info", JSON.stringify(retry.result));
    const retryTraces = live.proxy.hits().slice(beforeRetry);
    assert.strictEqual(
      retryTraces.filter((hit) => hit.method === "POST" && hit.path === "/issues.json").length,
      1,
      "explicit retry must send POST /issues.json once",
    );
    assert.strictEqual(
      retryTraces.filter((hit) => hit.method === "GET" && hit.path === "/issue_statuses.json").length,
      0,
      "explicit retry with frozen snapshot must not re-fetch /issue_statuses.json",
    );
    assert.strictEqual(live.engine().getRepository().getOperation(key, live.scope), undefined);
  } finally {
    dialogs.dispose();
    ui.dispose();
  }
});

liveTest("LIVE-S06", "中止記録の個別削除・一括削除と再編集許可による新operationId発行を確認する", async (live) => {
  const firstId = await live.createIssue({ subject: "LIVE-S06 first" });
  const secondId = await live.createIssue({ subject: "LIVE-S06 second" });
  await live.queueTicket(firstId, { subject: "LIVE-S06 first update" });
  await live.queueTicket(secondId, { subject: "LIVE-S06 second update" });
  live.proxy.arm({ method: "PUT", path: `/issues/${firstId}.json`, mode: "drop_after" });
  live.proxy.arm({ method: "PUT", path: `/issues/${secondId}.json`, mode: "drop_after" });

  const ui = await openLiveDashboard(live);
  try {
    await ui.click(`[data-sync-key*='"ticketId":${firstId}']`);
    await ui.click(`[data-sync-key*='"ticketId":${secondId}']`);
    const abandonConfirm = chooseConfirmation(vscode.l10n.t("Abandon sync and exclude"));
    try {
      await ui.click(`[data-abandon-key*='"ticketId":${firstId}']`);
      await ui.click(`[data-abandon-key*='"ticketId":${secondId}']`);
    } finally {
      abandonConfirm.dispose();
    }
    await ui.waitFor(() => (ui.store.getState().unsynced.abandonedItems?.length ?? 0) === 2, "two abandoned items");

    const docUri = `file:///live-s06-${firstId}.md`;
    await beginFreshTicketEdit(firstId, docUri, live.scope);
    const auth = getTicketEditAuthorization(firstId, live.scope);
    assert.ok(auth);
    assert.strictEqual(auth.documentUri, docUri);

    await ui.dom("#abandoned-toggle");
    const forgetOneConfirm = chooseConfirmation(vscode.l10n.t("Delete retained record"));
    try {
      await ui.click(`[data-forget-key*='"ticketId":${firstId}']`);
      await ui.waitFor(() => (ui.store.getState().unsynced.abandonedItems?.length ?? 0) === 1, "one abandoned left");
    } finally {
      forgetOneConfirm.dispose();
    }
    const forgetAllConfirm = chooseConfirmation(vscode.l10n.t("Delete all abandoned records"));
    try {
      await ui.click("#forget-all-abandoned-btn");
      await ui.waitFor(() => (ui.store.getState().unsynced.abandonedItems?.length ?? 0) === 0, "all abandoned removed");
    } finally {
      forgetAllConfirm.dispose();
    }
  } finally {
    ui.dispose();
  }
});
