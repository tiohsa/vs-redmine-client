import * as assert from "assert";
import * as fs from "fs";
import * as path from "path";
import { randomUUID } from "crypto";
import * as vscode from "vscode";
import {
  buildCommentEditorContent,
  buildTicketEditorContent,
  initializeTicketDraft,
  markDraftStatus,
  metadataFromTicket,
  registerNewTicketDraft,
  registerTicketEditor,
  resolveActiveTicketForEditor,
  updateCommentEditingStatusFromDocument,
  updateTicketDraftStatusFromDocument,
} from "../../layers/extension-host/features/sync-core";
import { openLiveDashboard } from "./dashboardHarness";
import { liveTest, type LiveFixture } from "./liveFixture";

type Dashboard = Awaited<ReturnType<typeof openLiveDashboard>>;

const withDashboard = async (live: LiveFixture, run: (dashboard: Dashboard) => Promise<void>): Promise<void> => {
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

const waitForRows = async (
  dashboard: Dashboard,
  ids: number[],
  excluded: number[] = [],
): Promise<string[]> => {
  const deadline = Date.now() + 15_000;
  let rows: string[] = [];
  while (Date.now() < deadline) {
    rows = await dashboard.read(".ticket-row[data-id]");
    if (
      ids.every((id) => rows.includes(String(id))) &&
      excluded.every((id) => !rows.includes(String(id)))
    ) {
      return rows;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`Expected rows ${ids.join(",")} excluding ${excluded.join(",")}, got ${rows.join(",")}`);
};

const createSiblingProject = async (live: LiveFixture, prefix: string): Promise<number> => {
  const identifier = `${prefix}-${randomUUID().slice(0, 8)}`;
  const { trackers } = await live.request<{ trackers: Array<{ id: number }> }>({
    method: "GET",
    path: "/trackers.json",
  });
  const { project } = await live.request<{ project: { id: number } }>({
    method: "POST",
    path: "/projects.json",
    body: {
      project: {
        name: identifier,
        identifier,
        is_public: false,
        tracker_ids: trackers.map(({ id }) => id),
        enabled_module_names: ["issue_tracking"],
      },
    },
  });
  return project.id;
};

const deleteProject = async (live: LiveFixture, projectId: number): Promise<void> => {
  await live.request({ method: "DELETE", path: `/projects/${projectId}.json` });
};

const openMarkdownEditor = async (
  live: LiveFixture,
  fileName: string,
  content: string,
): Promise<vscode.TextEditor> => {
  const uri = vscode.Uri.file(path.join(live.directory, fileName));
  fs.mkdirSync(path.dirname(uri.fsPath), { recursive: true });
  fs.writeFileSync(uri.fsPath, content, "utf8");
  const document = await vscode.workspace.openTextDocument(uri);
  return vscode.window.showTextDocument(document, { preview: false });
};

liveTest("LIVE-V01", "実Redmine一覧でクイックフィルター適用・0件表示・clear-filters-btn復元を確認する", async (live) => {
  const { issue_priorities: priorities } = await live.request<{
    issue_priorities: Array<{ id: number; name: string; position: number }>;
  }>({ method: "GET", path: "/enumerations/issue_priorities.json" });
  const sortedPriorities = [...priorities].sort((a, b) => b.position - a.position);
  const highPriority = sortedPriorities[0];
  const normalPriority = sortedPriorities.at(-1) ?? sortedPriorities[0];

  const overdueId = await live.createIssue({
    subject: "LIVE-V01 overdue",
    startDate: "2020-01-01",
    dueDate: "2020-01-15",
    priorityId: normalPriority.id,
  });
  const highId = await live.createIssue({
    subject: "LIVE-V01 high priority",
    dueDate: "2099-12-31",
    priorityId: highPriority.id,
  });
  const noMatchTerm = `nomatch-${randomUUID().replace(/-/g, "")}`;

  await withDashboard(live, async (dashboard) => {
    await waitForRows(dashboard, [overdueId, highId]);

    await dashboard.dom('[data-quick-filter="overdue"]');
    await dashboard.waitFor(
      () => !dashboard.store.getState().loading.tickets &&
        dashboard.store.getState().tickets.some((t) => t.id === overdueId) &&
        !dashboard.store.getState().tickets.some((t) => t.id === highId),
      "overdue quick filter applied",
    );

    await dashboard.dom('[data-quick-filter="overdue"]');
    await dashboard.waitFor(
      () => !dashboard.store.getState().loading.tickets &&
        dashboard.store.getState().tickets.some((t) => t.id === highId),
      "overdue filter cleared",
    );

    await dashboard.setValue("#search-input", noMatchTerm);
    await dashboard.waitFor(
      () => !dashboard.store.getState().loading.tickets &&
        dashboard.store.getState().tickets.length === 0,
      "zero search matches",
    );
    const clearButtons = await dashboard.read("#clear-filters-btn");
    assert.strictEqual(clearButtons.length, 1);

    await dashboard.dom("#clear-filters-btn");
    await waitForRows(dashboard, [overdueId, highId]);
  });
});

liveTest("LIVE-V02", "すべてのプロジェクト選択時に複数プロジェクトのチケットを実取得する", async (live) => {
  const siblingId = await createSiblingProject(live, "e2e-allproj");
  try {
    const firstIssueId = await live.createIssue({ subject: "LIVE-V02 project A" });
    const secondIssueId = await live.createIssue({
      projectId: siblingId,
      subject: "LIVE-V02 project B",
    });

    await withDashboard(live, async (dashboard) => {
      await waitForRows(dashboard, [firstIssueId], [secondIssueId]);
      await dashboard.dom("#project-select-trigger");
      const allOptions = await dashboard.read('[role="option"][data-project-id="0"]');
      assert.ok(allOptions.length >= 1, "All projects option must exist");
      await dashboard.dom('[role="option"][data-project-id="0"]');
      await dashboard.waitFor(
        () => dashboard.store.getState().selectedProject === undefined &&
          !dashboard.store.getState().loading.tickets,
        "all projects loaded",
      );
      await waitForRows(dashboard, [firstIssueId, secondIssueId]);
    });
  } finally {
    await deleteProject(live, siblingId);
  }
});

liveTest("LIVE-V03", "Editingタブに既存編集・新規下書き・コメント編集を集約し種別フィルターで絞る", async (live) => {
  const issueId = await live.createIssue({ subject: "LIVE-V03 editing ticket" });
  const initial = await live.readIssue(issueId);
  const ticketContent = buildTicketEditorContent({
    subject: "LIVE-V03 dirty subject",
    description: "Edited locally",
    metadata: metadataFromTicket(initial.ticket),
    controlFields: { mode: "ticket-update", issue_id: issueId, project_id: live.projectId },
  });
  const ticketEditor = await openMarkdownEditor(live, `redmine-client-ticket-${issueId}.md`, ticketContent);
  registerTicketEditor(issueId, ticketEditor, "primary", "ticket", live.projectId, live.scope);
  initializeTicketDraft(
    issueId,
    initial.ticket.subject,
    initial.ticket.description ?? "",
    metadataFromTicket(initial.ticket),
    initial.ticket.updatedAt,
    live.scope,
    live.projectId,
  );
  markDraftStatus(issueId, "Dirty", live.scope);
  updateTicketDraftStatusFromDocument(ticketEditor.document);

  const draftContent = buildTicketEditorContent({
    subject: "LIVE-V03 new draft",
    description: "New ticket draft",
    metadata: { ...live.metadata },
    controlFields: { mode: "ticket-create", project_id: live.projectId },
  });
  const draftEditor = await openMarkdownEditor(live, `redmine-client-new-ticket-${Date.now()}.md`, draftContent);
  registerNewTicketDraft(draftEditor, live.scope);
  await live.queueNewTicket({
    subject: "LIVE-V03 new draft",
    documentUri: draftEditor.document.uri.toString(),
    metadata: { ...live.metadata },
  });
  updateTicketDraftStatusFromDocument(draftEditor.document);

  const commentContent = buildCommentEditorContent(
    `---\nmode: comment-create\nissue_id: ${issueId}\n---\n\nLIVE-V03 new comment body\n`,
  );
  const commentEditor = await openMarkdownEditor(live, `redmine-client-ticket-${issueId}-new-comment.md`, commentContent);
  registerTicketEditor(issueId, commentEditor, "primary", "commentDraft", live.projectId, live.scope);
  updateCommentEditingStatusFromDocument(commentEditor.document);

  await withDashboard(live, async (dashboard) => {
    dashboard.controller.refreshUnsyncedPresentation();
    await dashboard.dom("#tab-editing");
    await dashboard.waitFor(
      () => (dashboard.store.getState().editing?.totalCount ?? 0) >= 3,
      "editing items populated",
    );
    const badge = await dashboard.read("#editing-badge");
    assert.ok(Number(badge[0]) >= 3);

    await dashboard.dom('[data-editing-filter="ticket"]');
    assert.ok(
      dashboard.store.getState().editing?.items.some((item) => item.kind === "ticket"),
      "dirty ticket item exists in editing view",
    );
    await dashboard.dom('[data-editing-filter="newTicket"]');
    assert.ok(
      dashboard.store.getState().editing?.items.some((item) => item.kind === "newTicket"),
      "new ticket draft exists in editing view",
    );
    await dashboard.dom('[data-editing-filter="comment"]');
    assert.ok(
      dashboard.store.getState().editing?.items.some((item) => item.kind === "comment"),
      "comment edit exists in editing view",
    );
    await dashboard.dom('[data-editing-filter="all"]');
  });
});

liveTest("LIVE-V04", "followActiveEditor有効時にアクティブエディター切替へDashboard選択が追従する", async (live) => {
  const firstId = await live.createIssue({ subject: "LIVE-V04 first" });
  const secondId = await live.createIssue({ subject: "LIVE-V04 second" });
  const firstRemote = await live.readIssue(firstId);
  const secondRemote = await live.readIssue(secondId);

  const configuration = vscode.workspace.getConfiguration("redmine-client");
  const previousFollow = configuration.inspect<boolean>("ticketList.followActiveEditor")?.globalValue;
  try {
    await configuration.update("ticketList.followActiveEditor", true, vscode.ConfigurationTarget.Global);
    const firstEditor = await openMarkdownEditor(
      live,
      `redmine-client-ticket-${firstId}.md`,
      buildTicketEditorContent({
        subject: firstRemote.ticket.subject,
        description: firstRemote.ticket.description ?? "",
        metadata: metadataFromTicket(firstRemote.ticket),
        controlFields: { mode: "ticket-update", issue_id: firstId, project_id: live.projectId },
      }),
    );
    registerTicketEditor(firstId, firstEditor, "primary", "ticket", live.projectId, live.scope);

    const secondEditor = await openMarkdownEditor(
      live,
      `redmine-client-ticket-${secondId}.md`,
      buildTicketEditorContent({
        subject: secondRemote.ticket.subject,
        description: secondRemote.ticket.description ?? "",
        metadata: metadataFromTicket(secondRemote.ticket),
        controlFields: { mode: "ticket-update", issue_id: secondId, project_id: live.projectId },
      }),
    );
    registerTicketEditor(secondId, secondEditor, "primary", "ticket", live.projectId, live.scope);

    await withDashboard(live, async (dashboard) => {
      await waitForRows(dashboard, [firstId, secondId]);
      const shownFirst = await vscode.window.showTextDocument(firstEditor.document, { preview: false });
      const activeFirst = resolveActiveTicketForEditor(shownFirst);
      assert.ok(activeFirst);
      await dashboard.controller.selectTicketForEditor(activeFirst.ticketId, activeFirst.connectionScope);
      await dashboard.waitFor(
        () => dashboard.store.getState().selectedTicketId === firstId,
        "followed first ticket",
      );
      const shownSecond = await vscode.window.showTextDocument(secondEditor.document, { preview: false });
      const activeSecond = resolveActiveTicketForEditor(shownSecond);
      assert.ok(activeSecond);
      await dashboard.controller.selectTicketForEditor(activeSecond.ticketId, activeSecond.connectionScope);
      await dashboard.waitFor(
        () => dashboard.store.getState().selectedTicketId === secondId,
        "followed second ticket",
      );
    });
  } finally {
    await configuration.update("ticketList.followActiveEditor", previousFollow, vscode.ConfigurationTarget.Global);
  }
});
