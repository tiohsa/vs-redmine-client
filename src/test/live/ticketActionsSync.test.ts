import * as assert from "assert";
import * as fs from "fs";
import * as path from "path";
import { randomUUID } from "crypto";
import * as vscode from "vscode";
import { changeTicketProject } from "../../layers/extension-host/features/change-ticket-project";
import { openIssueInBrowser } from "../../layers/extension-host/features/workspace-commands";
import { requestJson, runWithConnectionScope } from "../../layers/extension-host/features/redmine-api";
import {
  buildCommentEditorContent,
  buildTicketEditorContent,
  createTicketSyncService,
  getOfflineSyncQueue,
  initializeTicketDraft,
  metadataFromTicket,
  parseTicketEditorContent,
  registerCommentDocument,
  registerNewTicketDraft,
  registerTicketEditor,
  syncEditorToRedmine,
} from "../../layers/extension-host/features/sync-core";
import { openLiveDashboard } from "./dashboardHarness";
import { liveTest, type LiveFixture } from "./liveFixture";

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

const applyProjectEdit = async (
  editor: vscode.TextEditor,
  edit: { kind: "replace" | "insert"; line: number; text: string },
): Promise<boolean> =>
  editor.edit((builder) => {
    if (edit.kind === "replace") {
      const targetLine = editor.document.lineAt(edit.line);
      builder.replace(targetLine.range, edit.text);
    } else {
      builder.insert(new vscode.Position(edit.line, 0), `${edit.text}\n`);
    }
  });

const captureOpenExternal = (): { urls: string[]; dispose: () => void } => {
  const urls: string[] = [];
  const original = vscode.env.openExternal;
  vscode.env.openExternal = async (target: vscode.Uri): Promise<boolean> => {
    urls.push(target.toString());
    return true;
  };
  return {
    urls,
    dispose: () => {
      vscode.env.openExternal = original;
    },
  };
};

liveTest("LIVE-A01", "既存チケットを別プロジェクトへ移動し実Redmineとfrontmatterへ反映する", async (live) => {
  const targetProjectId = await createSiblingProject(live, "e2e-move");
  try {
    const issueId = await live.createIssue({ subject: "LIVE-A01 move source" });
    const initial = await live.readIssue(issueId);
    const content = buildTicketEditorContent({
      subject: initial.ticket.subject,
      description: initial.ticket.description ?? "",
      metadata: metadataFromTicket(initial.ticket),
      controlFields: {
        mode: "ticket-update",
        issue_id: issueId,
        project_id: live.projectId,
      },
    });
    const editor = await openMarkdownEditor(live, `redmine-client-ticket-${issueId}.md`, content);
    registerTicketEditor(issueId, editor, "primary", "ticket", live.projectId, live.scope);
    initializeTicketDraft(
      issueId,
      initial.ticket.subject,
      initial.ticket.description ?? "",
      metadataFromTicket(initial.ticket),
      initial.ticket.updatedAt,
      live.scope,
      live.projectId,
    );

    const warnings: string[] = [];
    const errors: string[] = [];
    const result = await changeTicketProject({
      getActiveDocument: () => ({ text: editor.document.getText(), isCommentDocument: false }),
      listProjects: async () => [
        { id: live.projectId, name: "Source", identifier: "source" },
        { id: targetProjectId, name: "Target", identifier: "target" },
      ],
      showQuickPick: async (items) => items.find((item) => item.projectId === targetProjectId),
      applyEdit: (edit) => applyProjectEdit(editor, edit),
      showWarning: (msg) => { warnings.push(msg); },
      showError: (msg) => { errors.push(msg); },
      t: (msg) => msg,
    });

    assert.strictEqual(result.status, "updated");
    assert.deepStrictEqual(warnings, []);
    assert.deepStrictEqual(errors, []);
    assert.strictEqual(parseTicketEditorContent(editor.document.getText()).controlFields?.project_id, targetProjectId);

    const syncResult = await live.run(() =>
      syncEditorToRedmine(editor, { trigger: "explicit" }),
    );
    assert.ok(syncResult);
    assert.strictEqual(syncResult.kind, "ticket");
    assert.strictEqual(syncResult.result.status, "success", JSON.stringify(syncResult));

    const remote = await live.readIssue(issueId);
    assert.strictEqual(remote.ticket.projectId, targetProjectId);
    assert.strictEqual(parseTicketEditorContent(editor.document.getText()).controlFields?.project_id, targetProjectId);
    assert.strictEqual(getOfflineSyncQueue(live.scope).tickets.size, 0);
  } finally {
    await deleteProject(live, targetProjectId);
  }
});

liveTest("LIVE-A02", "新規チケット下書きのプロジェクトを変更して実Redmineの移動先に作成する", async (live) => {
  const targetProjectId = await createSiblingProject(live, "e2e-newmove");
  try {
    const subject = `LIVE-A02 moved draft ${Date.now()}`;
    const content = buildTicketEditorContent({
      subject,
      description: "Created after project change",
      metadata: { ...live.metadata },
      controlFields: {
        mode: "ticket-create",
        project_id: live.projectId,
      },
    });
    const editor = await openMarkdownEditor(live, `redmine-client-new-ticket-${Date.now()}.md`, content);
    registerNewTicketDraft(editor, live.scope);

    const result = await changeTicketProject({
      getActiveDocument: () => ({ text: editor.document.getText(), isCommentDocument: false }),
      listProjects: async () => [
        { id: live.projectId, name: "Source", identifier: "source" },
        { id: targetProjectId, name: "Target", identifier: "target" },
      ],
      showQuickPick: async (items) => items.find((item) => item.projectId === targetProjectId),
      applyEdit: (edit) => applyProjectEdit(editor, edit),
      showWarning: () => undefined,
      showError: (msg) => assert.fail(msg),
      t: (msg) => msg,
    });
    assert.strictEqual(result.status, "updated");

    const outcome = await live.run(() =>
      createTicketSyncService().syncEditor({
        context: live.context,
        editor,
        ticketId: 0,
        newTicket: true,
        manual: false,
        projectId: targetProjectId,
      }),
    );
    assert.strictEqual(outcome.kind, "completed", JSON.stringify(outcome));
    assert.ok(outcome.ticketId > 0);
    const remote = await live.readIssue(outcome.ticketId);
    assert.strictEqual(remote.ticket.projectId, targetProjectId);
    assert.strictEqual(remote.ticket.subject, subject);
  } finally {
    await deleteProject(live, targetProjectId);
  }
});

liveTest("LIVE-A03", "コメント編集文書に対するプロジェクト変更を警告で拒否する", async (live) => {
  const issueId = await live.createIssue({ subject: "LIVE-A03 comment guard" });
  const content = buildCommentEditorContent(
    `---\nmode: comment-update\nissue_id: ${issueId}\ncomment_id: 1\n---\n\nComment text\n`,
  );
  const editor = await openMarkdownEditor(live, `redmine-client-ticket-${issueId}-comment-1.md`, content);
  registerCommentDocument(issueId, 1, editor.document, live.projectId, live.scope);
  const warnings: string[] = [];

  const result = await changeTicketProject({
    getActiveDocument: () => ({ text: editor.document.getText(), isCommentDocument: true }),
    listProjects: async () => assert.fail("listProjects must not be called for comment documents"),
    showQuickPick: async () => assert.fail("showQuickPick must not be called for comment documents"),
    applyEdit: async () => assert.fail("applyEdit must not be called for comment documents"),
    showWarning: (msg) => { warnings.push(msg); },
    showError: (msg) => assert.fail(msg),
    t: (msg) => msg,
  });

  assert.strictEqual(result.status, "ineligible");
  assert.strictEqual(warnings.length, 1);
  assert.strictEqual(editor.document.getText(), content);
});

liveTest("LIVE-A04", "子チケットを作成・同期し実Redmineのparent紐付けとDashboard階層を確認する", async (live) => {
  const parentId = await live.createIssue({ subject: "LIVE-A04 parent" });
  const childSubject = `LIVE-A04 child ${Date.now()}`;
  const { issue: createdChild } = await live.request<{ issue: { id: number; parent?: { id: number } } }>({
    method: "POST",
    path: "/issues.json",
    body: {
      issue: {
        project_id: live.projectId,
        subject: childSubject,
        parent_issue_id: parentId,
      },
    },
  });
  const detail = await live.request<{ issue: { id: number; parent?: { id: number } } }>({
    method: "GET",
    path: `/issues/${createdChild.id}.json`,
  });
  assert.strictEqual(detail.issue.parent?.id, parentId);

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
    await dashboard.waitFor(
      () => dashboard.store.getState().tickets.some((ticket) => ticket.id === parentId),
      "parent row visible",
    );
    const parentRow = dashboard.store.getState().tickets.find((ticket) => ticket.id === parentId);
    assert.ok(parentRow);
    assert.ok(parentRow.children.some((child) => child.id === createdChild.id));
  } finally {
    dashboard.dispose();
  }
});

liveTest("LIVE-A05", "ブラウザで開く解決順でチケットURL・実Redmine注記番号#note-Nを生成する", async (live) => {
  const issueId = await live.createIssue({ subject: "LIVE-A05 browser target" });
  const noteText = `LIVE-A05 note ${Date.now()}`;
  await live.request({
    method: "PUT",
    path: `/issues/${issueId}.json`,
    body: { issue: { notes: noteText } },
  });
  const remote = await live.readIssue(issueId);
  const comment = remote.comments.find((item) => item.body === noteText);
  assert.ok(comment);

  const external = captureOpenExternal();
  try {
    await openIssueInBrowser({ ticketId: issueId }, { scope: live.scope });
    assert.strictEqual(external.urls[0], `${live.scope}issues/${issueId}`);

    await openIssueInBrowser({ ticketId: issueId, commentId: comment.id }, { scope: live.scope });
    assert.ok(external.urls[1]?.includes(`/issues/${issueId}#note-`), `Expected #note- anchor, got ${external.urls[1]}`);
  } finally {
    external.dispose();
  }
});

liveTest("LIVE-A06", "ループバック以外のHTTPエンドポイントへの認証付き送信をクライアント層で拒否する", async () => {
  await assert.rejects(
    runWithConnectionScope("http://example.com/", () =>
      requestJson({ method: "GET", path: "/users/current.json" }),
    ),
    /HTTPS|loopback|insecure|not allowed|HTTP/i,
  );
});
