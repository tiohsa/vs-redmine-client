import * as assert from "assert";
import * as vscode from "vscode";
import { performSyncOnSave } from "../layers/extension-host/features/sync-core";
import { createSyncController } from "../layers/extension-host/features/sync-core";
import { createSyncEngine } from "../layers/extension-host/features/sync-core";
import { clearTicketDrafts } from "../layers/extension-host/features/sync-core";
import { clearNewTicketDrafts } from "../layers/extension-host/features/ticket-workspace";
import { suppressSaveSync, releaseSaveSync } from "../layers/extension-host/features/ticket-workspace";
import { clearOfflineSyncQueueAsync, getActiveScope, getOfflineSyncQueue } from "../layers/extension-host/features/sync-core";
import { buildCommentCreateFileContent, buildCommentUpdateFileContent } from "../layers/extension-host/features/ticket-workspace";
import { clearRegistry, registerNewCommentDraft } from "../layers/extension-host/features/sync-core";
import { createEditorStub } from "./helpers/editorStubs";

const makeNoopProvider = (): {
  refresh: () => void;
  notifyChange: () => void;
  refreshForTicket: (id: number) => void;
  updateTicketSubject: (id: number, s: string) => void;
  setSelectedProjectId: (id: number) => Promise<void>;
} => ({
  refresh: () => undefined,
  notifyChange: () => undefined,
  refreshForTicket: () => undefined,
  updateTicketSubject: () => undefined,
  setSelectedProjectId: async () => undefined,
});

const makeSyncEngineStub = () => ({
  syncOne: async () => ({
    kind: "failed_before_commit" as const,
    error: new Error("sync is outside serialization test scope"),
  }),
});

// コメント更新ファイルのコンテンツを生成するヘルパー
// source_notes_hash に意図的に一致しないハッシュを使い、addOfflineCommentUpdateAsync が呼ばれるようにする
const buildCommentUpdateContent = (body: string): string =>
  buildCommentUpdateFileContent(
    { issueId: 50, journalId: 888, sourceNotesHash: "sha256:fakehash_notmatching" },
    body,
  );

suite("0.1.3 安定化: 保存トリガー同期のシリアライゼーション", () => {
  teardown(async () => {
    clearTicketDrafts();
    clearNewTicketDrafts();
    await clearOfflineSyncQueueAsync();
    clearRegistry();
  });

  test("suppressSaveSync 有効時は syncOnSave が即座にスキップされる", (done) => {
    const callLog: string[] = [];
    const uri = vscode.Uri.parse("file:///tmp/test-suppress.md");

    const ctrl = createSyncController({
      ticketsPresentation: makeNoopProvider(),
      commentsPresentation: makeNoopProvider(),
      unsyncedPresentation: makeNoopProvider(),
      notifications: {
        notifyTicketSaveResult: (r: { status: string }) => callLog.push(`ticket:${r.status}`),
        notifyCommentSaveResult: (r: { status: string }) => callLog.push(`comment:${r.status}`),
      } as unknown as import("../layers/extension-host/features/sync-core").NotificationController,
    registerEditorDocument: () => undefined,
    syncEngine: makeSyncEngineStub(),
    });

    suppressSaveSync(uri.toString());

    const doc = {
      uri,
      getText: () => "",
    } as vscode.TextDocument;

    ctrl.syncOnSave(doc);

    // debounce 後に何も実行されないことを確認（300ms 待機）
    setTimeout(() => {
      releaseSaveSync(uri.toString());
      assert.deepStrictEqual(callLog, [], "suppressSaveSync 有効時は通知が発生しないこと");
      done();
    }, 350);
  });

  test("同一 URI への連続保存は debounce によりまとめられ、最後のコンテンツが処理される", (done) => {
    // コメント更新ファイル URI（performSyncOnSave の comment-update パスを経由する）
    const uri = vscode.Uri.parse("file:///tmp/redmine-client-comment-update-50-888.md");
    const refreshCount = { count: 0 };
    const refreshedCommentTickets: number[] = [];

    const ctrl = createSyncController({
      ticketsPresentation: makeNoopProvider(),
      commentsPresentation: {
        ...makeNoopProvider(),
        refreshForTicket: (id) => { refreshedCommentTickets.push(id); },
      },
      unsyncedPresentation: {
        ...makeNoopProvider(),
        refresh: () => { refreshCount.count++; },
      },
      notifications: {
        notifyTicketSaveResult: () => undefined,
        notifyCommentSaveResult: () => undefined,
      } as unknown as import("../layers/extension-host/features/sync-core").NotificationController,
    registerEditorDocument: () => undefined,
    syncEngine: makeSyncEngineStub(),
    });

    // 3 回の連続保存を 20ms 間隔で発火（最後のコンテンツが "Save 3"）
    const makeDoc = (body: string): vscode.TextDocument => ({
      uri,
      getText: () => buildCommentUpdateContent(body),
    } as vscode.TextDocument);

    ctrl.syncOnSave(makeDoc("Save 1"));
    setTimeout(() => ctrl.syncOnSave(makeDoc("Save 2")), 20);
    setTimeout(() => ctrl.syncOnSave(makeDoc("Save 3")), 40);

    // debounce (150ms) + 処理時間を十分に超えた後に検証
    setTimeout(() => {
      // debounce により 3 回の syncOnSave が 1 回の処理に集約されるべき
      assert.strictEqual(refreshCount.count, 1, "debounce により refresh は 1 回のみ呼ばれるべき");
      assert.deepStrictEqual(
        refreshedCommentTickets,
        [50],
        "コメント更新ファイル保存後に対象チケットのコメント一覧が refresh されるべき",
      );

      // 最後のコンテンツ "Save 3" がキューに追加されているべき
      const queue = getOfflineSyncQueue();
      const entry = queue.comments.find((c) => c.commentId === 888);
      assert.ok(entry, "コメント更新エントリがキューに存在すること");
      assert.strictEqual(entry?.body, "Save 3", "最後に保存したコンテンツがキューに反映されること");

      done();
    }, 400);
  });

  test("異なる URI の保存は独立して処理される", (done) => {
    const uri1 = vscode.Uri.parse("file:///tmp/redmine-client-comment-update-51-901.md");
    const uri2 = vscode.Uri.parse("file:///tmp/redmine-client-comment-update-52-902.md");

    const makeCommentContent = (issueId: number, journalId: number, body: string): string =>
      buildCommentUpdateFileContent(
        { issueId, journalId, sourceNotesHash: "sha256:fakehash_notmatching" },
        body,
      );

    const refreshCount = { count: 0 };
    const refreshedCommentTickets: number[] = [];

    const ctrl = createSyncController({
      ticketsPresentation: makeNoopProvider(),
      commentsPresentation: {
        ...makeNoopProvider(),
        refreshForTicket: (id) => { refreshedCommentTickets.push(id); },
      },
      unsyncedPresentation: {
        ...makeNoopProvider(),
        refresh: () => { refreshCount.count++; },
      },
      notifications: {
        notifyTicketSaveResult: () => undefined,
        notifyCommentSaveResult: () => undefined,
      } as unknown as import("../layers/extension-host/features/sync-core").NotificationController,
    registerEditorDocument: () => undefined,
    syncEngine: makeSyncEngineStub(),
    });

    const doc1 = { uri: uri1, getText: () => makeCommentContent(51, 901, "Doc1 body") } as vscode.TextDocument;
    const doc2 = { uri: uri2, getText: () => makeCommentContent(52, 902, "Doc2 body") } as vscode.TextDocument;

    // 2 つの異なる URI を同時に保存
    ctrl.syncOnSave(doc1);
    ctrl.syncOnSave(doc2);

    // debounce 後、両方のドキュメントが独立して処理されることを確認
    setTimeout(() => {
      assert.strictEqual(refreshCount.count, 2, "異なる URI はそれぞれ独立して処理され、refresh が 2 回呼ばれるべき");
      assert.deepStrictEqual(
        refreshedCommentTickets.sort((a, b) => a - b),
        [51, 52],
        "各コメント更新ファイルの対象チケットごとにコメント一覧が refresh されるべき",
      );

      const queue = getOfflineSyncQueue();
      const entry1 = queue.comments.find((c) => c.commentId === 901);
      const entry2 = queue.comments.find((c) => c.commentId === 902);
      assert.ok(entry1, "URI1 のコメント更新エントリがキューに存在すること");
      assert.ok(entry2, "URI2 のコメント更新エントリがキューに存在すること");
      assert.strictEqual(entry1?.body, "Doc1 body", "URI1 のコンテンツが正しくキューに反映されること");
      assert.strictEqual(entry2?.body, "Doc2 body", "URI2 のコンテンツが正しくキューに反映されること");

      done();
    }, 400);
  });

  test("新規コメント保存後に未同期一覧と対象コメント一覧を更新する", (done) => {
    const uri = vscode.Uri.parse("file:///tmp/redmine-client-new-comment-50.md");
    const unsyncedRefreshCount = { count: 0 };
    const refreshedCommentTickets: number[] = [];

    const ctrl = createSyncController({
      ticketsPresentation: makeNoopProvider(),
      commentsPresentation: {
        ...makeNoopProvider(),
        refreshForTicket: (id) => { refreshedCommentTickets.push(id); },
      },
      unsyncedPresentation: {
        ...makeNoopProvider(),
        refresh: () => { unsyncedRefreshCount.count++; },
      },
      notifications: {
        notifyTicketSaveResult: () => undefined,
        notifyCommentSaveResult: () => undefined,
      } as unknown as import("../layers/extension-host/features/sync-core").NotificationController,
    registerEditorDocument: () => undefined,
    syncEngine: makeSyncEngineStub(),
    });

    const doc = {
      uri,
      getText: () => "Queued new comment",
    } as vscode.TextDocument;

    ctrl.syncOnSave(doc);

    setTimeout(() => {
      assert.strictEqual(unsyncedRefreshCount.count, 1, "新規コメント保存後に未同期一覧が refresh されるべき");
      assert.deepStrictEqual(
        refreshedCommentTickets,
        [50],
        "新規コメント保存後に対象チケットのコメント一覧が refresh されるべき",
      );

      const queue = getOfflineSyncQueue();
      const entry = queue.comments.find((c) => c.ticketId === 50 && c.commentId === undefined);
      assert.ok(entry, "新規コメント更新エントリがキューに存在すること");
      assert.strictEqual(entry?.body, "Queued new comment");
      assert.strictEqual(entry?.documentUri, uri.toString());

      done();
    }, 400);
  });

  test("開いている新規コメントエディタ保存後も未同期一覧と対象コメント一覧を更新する", async () => {
    const uri = vscode.Uri.parse("untitled:redmine-client-new-comment-60.md");
    const editor = createEditorStub(uri, "Queued new comment from editor");
    registerNewCommentDraft(60, editor);
    const unsyncedRefreshCount = { count: 0 };
    const refreshedCommentTickets: number[] = [];

    await performSyncOnSave(editor.document, editor, {
      ticketsPresentation: makeNoopProvider(),
      commentsPresentation: {
        ...makeNoopProvider(),
        refreshForTicket: (id) => { refreshedCommentTickets.push(id); },
      },
      unsyncedPresentation: {
        ...makeNoopProvider(),
        refresh: () => { unsyncedRefreshCount.count++; },
      },
      notifications: {
        notifyTicketSaveResult: () => undefined,
        notifyCommentSaveResult: () => undefined,
      } as unknown as import("../layers/extension-host/features/sync-core").NotificationController,
      updateTicketListSubject: () => undefined,
    });

    assert.strictEqual(unsyncedRefreshCount.count, 1, "開いている新規コメント保存後に未同期一覧が refresh されるべき");
    assert.deepStrictEqual(
      refreshedCommentTickets,
      [60],
      "開いている新規コメント保存後に対象チケットのコメント一覧が refresh されるべき",
    );

    const queue = getOfflineSyncQueue();
    const entry = queue.comments.find((c) => c.ticketId === 60 && c.commentId === undefined);
    assert.ok(entry, "開いている新規コメントのキューが存在すること");
    assert.strictEqual(entry?.body, "Queued new comment from editor");
    assert.strictEqual(entry?.documentUri, uri.toString());
  });

  test("新規コメントの先頭見出しを保存から対象チケットへの同期まで保持する", async () => {
    const uri = vscode.Uri.parse("untitled:redmine-client-new-comment-61.md");
    const body = "# 作成者が入力した見出し\n\n本文";
    const editor = createEditorStub(uri, buildCommentCreateFileContent(61) + body);
    registerNewCommentDraft(61, editor);
    const sent: Array<{ ticketId: number; body: string }> = [];
    const engine = createSyncEngine({ comments: {
      addComment: async (ticketId, notes) => { sent.push({ ticketId, body: notes }); },
      getIssueDetail: async () => ({
        ticket: { id: 61, subject: "Ticket", projectId: 5 },
        comments: [{ id: 701, body, authorId: 7, ticketId: 61, authorName: "User", editableByCurrentUser: true }],
      }),
      getCurrentUserId: async () => 7,
    } });

    await performSyncOnSave(editor.document, editor, {
      ticketsPresentation: makeNoopProvider(),
      commentsPresentation: makeNoopProvider(),
      unsyncedPresentation: makeNoopProvider(),
      notifications: {
        notifyTicketSaveResult: () => undefined,
        notifyCommentSaveResult: () => undefined,
      },
      updateTicketListSubject: () => undefined,
    });

    const entry = getOfflineSyncQueue().comments.find((comment) => comment.ticketId === 61);
    assert.ok(entry);
    assert.strictEqual(entry.body, body);
    const outcome = await engine.syncOne(
      { kind: "comment", ticketId: 61, documentUri: uri.toString() },
      { connectionScope: getActiveScope() },
    );
    assert.ok(
      outcome.kind === "completed" || outcome.kind === "remote_committed",
      JSON.stringify(outcome, (_key, value: unknown) => value instanceof Error ? value.message : value),
    );
    assert.deepStrictEqual(sent, [{ ticketId: 61, body }]);
  });
});
