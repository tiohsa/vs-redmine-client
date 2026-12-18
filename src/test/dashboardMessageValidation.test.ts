import * as assert from "assert";
import { validateDashboardMessage } from "../layers/extension-host/features/dashboard";

suite("Dashboard メッセージバリデーション", () => {
  test("null は拒否される", () => {
    const r = validateDashboardMessage(null);
    assert.strictEqual(r.ok, false);
  });

  test("文字列は拒否される", () => {
    const r = validateDashboardMessage("hello");
    assert.strictEqual(r.ok, false);
  });

  test("type なしは拒否される", () => {
    const r = validateDashboardMessage({ requestId: "1" });
    assert.strictEqual(r.ok, false);
  });

  test("requestId なしは拒否される", () => {
    const r = validateDashboardMessage({ type: "dashboard.ready" });
    assert.strictEqual(r.ok, false);
  });

  test("未知のメッセージタイプは拒否される", () => {
    const r = validateDashboardMessage({ type: "unknown.message", requestId: "x" });
    assert.strictEqual(r.ok, false);
  });

  test("dashboard.ready は受け入れられる", () => {
    const r = validateDashboardMessage({ type: "dashboard.ready", requestId: "r1" });
    assert.strictEqual(r.ok, true);
  });

  test("dashboard.ready: quickFilters を検証し重複を排除する", () => {
    const valid = validateDashboardMessage({
      type: "dashboard.ready",
      requestId: "r1b",
      quickFilters: ["open", "mine", "open"],
    });
    assert.deepStrictEqual(valid, {
      ok: true,
      request: { type: "dashboard.ready", requestId: "r1b", quickFilters: ["open", "mine"] },
    });
    assert.strictEqual(
      validateDashboardMessage({ type: "dashboard.ready", requestId: "r1c", quickFilters: ["invalid"] }).ok,
      false,
    );
  });

  test("tickets.setQuickFilters: 許可されたクイックフィルター配列のみ受け入れる", () => {
    assert.deepStrictEqual(
      validateDashboardMessage({ type: "tickets.setQuickFilters", requestId: "q1", quickFilters: ["open", "high"] }),
      { ok: true, request: { type: "tickets.setQuickFilters", requestId: "q1", quickFilters: ["open", "high"] } },
    );
    assert.strictEqual(
      validateDashboardMessage({ type: "tickets.setQuickFilters", requestId: "q2", quickFilters: "open" }).ok,
      false,
    );
    assert.strictEqual(
      validateDashboardMessage({ type: "tickets.setQuickFilters", requestId: "q3", quickFilters: ["unknown"] }).ok,
      false,
    );
  });

  test("dashboard.refresh は受け入れられる", () => {
    const r = validateDashboardMessage({ type: "dashboard.refresh", requestId: "r2" });
    assert.strictEqual(r.ok, true);
  });

  test("dashboard.resetCache は有効な request として受け入れられる", () => {
    const r = validateDashboardMessage({ type: "dashboard.resetCache", requestId: "r3" });
    assert.strictEqual(r.ok, true);
    if (r.ok) {
      assert.strictEqual(r.request.type, "dashboard.resetCache");
    }
  });

  test("tickets.searchAllProjects: query が文字列でないと拒否される", () => {
    const r = validateDashboardMessage({ type: "tickets.searchAllProjects", requestId: "r", query: 123 });
    assert.strictEqual(r.ok, false);
  });

  test("tickets.searchAllProjects: 正常", () => {
    const r = validateDashboardMessage({ type: "tickets.searchAllProjects", requestId: "r", query: "123" });
    assert.strictEqual(r.ok, true);
    if (r.ok) {
      assert.strictEqual(r.request.type, "tickets.searchAllProjects");
      assert.strictEqual(r.request.query, "123");
    }
  });

  test("project.select: projectId が数値でないと拒否される", () => {
    const r = validateDashboardMessage({ type: "project.select", requestId: "r", projectId: "abc" });
    assert.strictEqual(r.ok, false);
  });

  test("project.select: 正常", () => {
    const r = validateDashboardMessage({ type: "project.select", requestId: "r", projectId: 5 });
    assert.strictEqual(r.ok, true);
    if (r.ok) {
      assert.strictEqual(r.request.type, "project.select");
    }
  });

  test("project.toggleChildren: boolean でないと拒否される", () => {
    const r = validateDashboardMessage({ type: "project.toggleChildren", requestId: "r", includeChildProjects: 1 });
    assert.strictEqual(r.ok, false);
  });

  test("project.toggleChildren: 正常", () => {
    const r = validateDashboardMessage({ type: "project.toggleChildren", requestId: "r", includeChildProjects: true });
    assert.strictEqual(r.ok, true);
    const withQuery = validateDashboardMessage({
      type: "project.toggleChildren",
      requestId: "rq",
      includeChildProjects: false,
      query: "bug",
    });
    assert.deepStrictEqual(withQuery, {
      ok: true,
      request: { type: "project.toggleChildren", requestId: "rq", includeChildProjects: false, query: "bug" },
    });
    assert.strictEqual(
      validateDashboardMessage({ type: "project.toggleChildren", requestId: "ri", includeChildProjects: true, query: 1 }).ok,
      false,
    );
  });

  test("ticket.select: ticketId が数値でないと拒否される", () => {
    const r = validateDashboardMessage({ type: "ticket.select", requestId: "r", ticketId: null });
    assert.strictEqual(r.ok, false);
  });

  test("ticket.select: 正常", () => {
    const r = validateDashboardMessage({ type: "ticket.select", requestId: "r", ticketId: 42 });
    assert.strictEqual(r.ok, true);
  });

  test("ticket.cancelDetail: 正常", () => {
    const r = validateDashboardMessage({ type: "ticket.cancelDetail", requestId: "r" });
    assert.strictEqual(r.ok, true);
  });

  test("削除メッセージは描画時の接続世代と正の安全な整数 ID を要求する", () => {
    const ticket = { type: "deleteTicket", requestId: "ticket", ticketId: 42, connectionGeneration: 0 };
    const comment = { type: "deleteComment", requestId: "comment", ticketId: 42, commentId: 91, connectionGeneration: 5 };
    assert.deepStrictEqual(validateDashboardMessage(ticket), { ok: true, request: ticket });
    assert.deepStrictEqual(validateDashboardMessage(comment), { ok: true, request: comment });
    for (const invalid of [0, -1, 1.5, "42", Number.MAX_SAFE_INTEGER + 1]) {
      assert.strictEqual(validateDashboardMessage({ ...ticket, ticketId: invalid }).ok, false);
      assert.strictEqual(validateDashboardMessage({ ...comment, commentId: invalid }).ok, false);
    }
    for (const connectionGeneration of [undefined, -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      assert.strictEqual(validateDashboardMessage({ ...ticket, connectionGeneration }).ok, false);
      assert.strictEqual(validateDashboardMessage({ ...comment, connectionGeneration }).ok, false);
    }
  });

  test("保留項目を開く要求は項目 ID だけをホストへ渡す", () => {
    const request = { type: "unsynced.openPendingChange", requestId: "pending", itemId: "a".repeat(64) };
    assert.deepStrictEqual(validateDashboardMessage({ ...request, documentUri: "file:///untrusted.md" }), { ok: true, request });
    assert.strictEqual(validateDashboardMessage({ ...request, itemId: "file:///untrusted.md" }).ok, false);
  });

  test("下書き破棄は項目 ID を要求し、エディターのパスや別の接続先を受け取らない", () => {
    const request = { type: "unsynced.discardPendingChange", requestId: "pending", itemId: "b".repeat(64) };
    assert.deepStrictEqual(validateDashboardMessage({ ...request, connectionScope: "https://another.invalid/", documentUri: "file:///other.md" }), { ok: true, request });
    assert.strictEqual(validateDashboardMessage({ ...request, itemId: "file:///untrusted.md" }).ok, false);
  });

  test("ticket.createChild: parentTicketId が数値でないと拒否される", () => {
    const r = validateDashboardMessage({ type: "ticket.createChild", requestId: "r", parentTicketId: "bad" });
    assert.strictEqual(r.ok, false);
  });

  test("ticket.createChild: 正常", () => {
    const r = validateDashboardMessage({ type: "ticket.createChild", requestId: "r", parentTicketId: 10 });
    assert.strictEqual(r.ok, true);
  });

  test("ticket.syncNewTicketDraftFromComposer: 正常", () => {
    const r = validateDashboardMessage({ type: "ticket.syncNewTicketDraftFromComposer", requestId: "r-sync" });
    assert.strictEqual(r.ok, true);
  });

  test("comment.edit: commentId が数値でないと拒否される", () => {
    const r = validateDashboardMessage({ type: "comment.edit", requestId: "r", ticketId: 1, commentId: "x" });
    assert.strictEqual(r.ok, false);
  });

  test("comment.edit: 正常", () => {
    const r = validateDashboardMessage({ type: "comment.edit", requestId: "r", ticketId: 1, commentId: 99 });
    assert.strictEqual(r.ok, true);
  });

  test("comment.syncSelected: ticketId が正の整数でないと拒否される", () => {
    assert.strictEqual(validateDashboardMessage({ type: "comment.syncSelected", requestId: "r", ticketId: 0, commentId: 1 }).ok, false);
    assert.strictEqual(validateDashboardMessage({ type: "comment.syncSelected", requestId: "r", ticketId: "1", commentId: 1 }).ok, false);
  });

  test("comment.syncSelected: commentId と documentUri が両方ないと拒否される", () => {
    const r = validateDashboardMessage({ type: "comment.syncSelected", requestId: "r", ticketId: 10 });
    assert.strictEqual(r.ok, false);
  });

  test("comment.syncSelected: 不正な commentId や空の documentUri は拒否される", () => {
    assert.strictEqual(validateDashboardMessage({ type: "comment.syncSelected", requestId: "r", ticketId: 10, commentId: 0 }).ok, false);
    assert.strictEqual(validateDashboardMessage({ type: "comment.syncSelected", requestId: "r", ticketId: 10, documentUri: "" }).ok, false);
  });

  test("comment.syncSelected: commentId 指定 / documentUri 指定の正常系", () => {
    const byId = validateDashboardMessage({ type: "comment.syncSelected", requestId: "r1", ticketId: 10, commentId: 55 });
    assert.strictEqual(byId.ok, true);
    if (byId.ok && byId.request.type === "comment.syncSelected") {
      assert.strictEqual(byId.request.ticketId, 10);
      assert.strictEqual(byId.request.commentId, 55);
      assert.strictEqual(byId.request.documentUri, undefined);
    }

    const byUri = validateDashboardMessage({ type: "comment.syncSelected", requestId: "r2", ticketId: 10, documentUri: "file:///tmp/draft.md" });
    assert.strictEqual(byUri.ok, true);
    if (byUri.ok && byUri.request.type === "comment.syncSelected") {
      assert.strictEqual(byUri.request.ticketId, 10);
      assert.strictEqual(byUri.request.commentId, undefined);
      assert.strictEqual(byUri.request.documentUri, "file:///tmp/draft.md");
    }
  });

  test("unsynced.syncOne: key が無効だと拒否される", () => {
    const r = validateDashboardMessage({ type: "unsynced.syncOne", requestId: "r", key: { kind: "bad" } });
    assert.strictEqual(r.ok, false);
  });

  test("unsynced.syncOne: ticket key 正常", () => {
    const r = validateDashboardMessage({ type: "unsynced.syncOne", requestId: "r", key: { kind: "ticket", ticketId: 5 } });
    assert.strictEqual(r.ok, true);
  });

  test("unsynced.syncOne: newTicket key 正常", () => {
    const r = validateDashboardMessage({ type: "unsynced.syncOne", requestId: "r", key: { kind: "newTicket", documentUri: "file:///a.md" } });
    assert.strictEqual(r.ok, true);
  });

  test("unsynced.syncOne: URI なしでも queueId があれば正常", () => {
    const r = validateDashboardMessage({ type: "unsynced.syncOne", requestId: "r", key: { kind: "newTicket", queueId: "queue-1" } });
    assert.strictEqual(r.ok, true);
  });

  test("unsynced.syncOne: newTicket key の documentUri が空なら拒否される", () => {
    const r = validateDashboardMessage({ type: "unsynced.syncOne", requestId: "r", key: { kind: "newTicket", documentUri: "" } });
    assert.strictEqual(r.ok, false);
  });

  test("unsynced.syncOne: newTicket key に識別子がなければ拒否される", () => {
    const r = validateDashboardMessage({ type: "unsynced.syncOne", requestId: "r", key: { kind: "newTicket" } });
    assert.strictEqual(r.ok, false);
  });

  test("unsynced.syncOne: comment key に ticketId がないと拒否される", () => {
    const r = validateDashboardMessage({ type: "unsynced.syncOne", requestId: "r", key: { kind: "comment", commentId: 1, documentUri: "file:///a.md" } });
    assert.strictEqual(r.ok, false);
  });

  test("unsynced.syncOne: comment key に ticketId が 0 だと拒否される", () => {
    const r = validateDashboardMessage({ type: "unsynced.syncOne", requestId: "r", key: { kind: "comment", ticketId: 0, commentId: 1, documentUri: "file:///a.md" } });
    assert.strictEqual(r.ok, false);
  });

  test("unsynced.syncOne: comment key に commentId と documentUri が両方ないと拒否される", () => {
    const r = validateDashboardMessage({ type: "unsynced.syncOne", requestId: "r", key: { kind: "comment", ticketId: 42 } });
    assert.strictEqual(r.ok, false);
  });

  test("unsynced.syncOne: comment key の documentUri が空なら拒否される", () => {
    const r = validateDashboardMessage({ type: "unsynced.syncOne", requestId: "r", key: { kind: "comment", ticketId: 42, documentUri: "" } });
    assert.strictEqual(r.ok, false);
  });

  test("unsynced.syncOne: comment key 正常", () => {
    const r = validateDashboardMessage({ type: "unsynced.syncOne", requestId: "r", key: { kind: "comment", ticketId: 42, commentId: 1, documentUri: "file:///a.md" } });
    assert.strictEqual(r.ok, true);
  });

  test("unsynced.openLocalFile: documentUri が文字列でないと拒否される", () => {
    const r = validateDashboardMessage({ type: "unsynced.openLocalFile", requestId: "r", documentUri: 123 });
    assert.strictEqual(r.ok, false);
  });

  test("unsynced.openLocalFile: documentUri が空なら拒否される", () => {
    const r = validateDashboardMessage({ type: "unsynced.openLocalFile", requestId: "r", documentUri: "" });
    assert.strictEqual(r.ok, false);
  });

  test("settings.update: patch がオブジェクトでないと拒否される", () => {
    const r = validateDashboardMessage({ type: "settings.update", requestId: "r", patch: "bad" });
    assert.strictEqual(r.ok, false);
  });

  test("settings.update: ID配列に文字列が含まれると拒否される", () => {
    const r = validateDashboardMessage({
      type: "settings.update",
      requestId: "r",
      patch: { filters: { priorityIds: [1, "2"] } },
    });
    assert.strictEqual(r.ok, false);
  });

  test("settings.update: ID配列に0が含まれると拒否される", () => {
    const r = validateDashboardMessage({
      type: "settings.update",
      requestId: "r",
      patch: { filters: { trackerIds: [0] } },
    });
    assert.strictEqual(r.ok, false);
  });

  test("settings.update: ID配列が正の整数なら受け入れられる", () => {
    const r = validateDashboardMessage({
      type: "settings.update",
      requestId: "r",
      patch: { filters: { priorityIds: [1, 2], statusIds: [3], trackerIds: [4], assigneeIds: [5] } },
    });
    assert.strictEqual(r.ok, true);
  });

  test("settings.update: syncFilter は拒否される", () => {
    for (const syncFilter of ["all", "dirty", "editing", "unsynced", "invalid"]) {
      assert.strictEqual(
        validateDashboardMessage({ type: "settings.update", requestId: "r", patch: { filters: { syncFilter } } }).ok,
        false,
      );
    }
  });

  test("tickets.setQuickFilters: editing は拒否され 4 種のみ許可される", () => {
    assert.strictEqual(
      validateDashboardMessage({ type: "tickets.setQuickFilters", requestId: "r", quickFilters: ["mine", "open", "overdue", "high"] }).ok,
      true,
    );
    assert.strictEqual(
      validateDashboardMessage({ type: "tickets.setQuickFilters", requestId: "r", quickFilters: ["open", "editing"] }).ok,
      false,
    );
  });

  test("comment.openDraft: 正の ticketId と任意の文字列 documentUri のみ許可される", () => {
    assert.strictEqual(validateDashboardMessage({ type: "comment.openDraft", requestId: "r", ticketId: 10 }).ok, true);
    assert.strictEqual(
      validateDashboardMessage({ type: "comment.openDraft", requestId: "r", ticketId: 10, documentUri: "untitled:c.md" }).ok,
      true,
    );
    assert.strictEqual(validateDashboardMessage({ type: "comment.openDraft", requestId: "r", ticketId: 0 }).ok, false);
    assert.strictEqual(
      validateDashboardMessage({ type: "comment.openDraft", requestId: "r", ticketId: 10, documentUri: 123 }).ok,
      false,
    );
  });

  test("settings.update: 正常", () => {
    const r = validateDashboardMessage({ type: "settings.update", requestId: "r", patch: {} });
    assert.strictEqual(r.ok, true);
  });

  test("settings.reset: 正常", () => {
    const r = validateDashboardMessage({ type: "settings.reset", requestId: "r" });
    assert.strictEqual(r.ok, true);
  });

  test("unsynced.abandonOne は対象キーを検証する", () => {
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.abandonOne", requestId: "r", key: { kind: "comment", ticketId: 1 },
    }).ok, false);
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.abandonOne", requestId: "r", key: { kind: "newTicket", documentUri: "file:///draft.md" },
    }).ok, true);
  });

  test("unsynced.startNewTicketEdit は正の ticketId のみ受け付ける", () => {
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.startNewTicketEdit", requestId: "r", ticketId: 0,
    }).ok, false);
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.startNewTicketEdit", requestId: "r", ticketId: 904,
    }).ok, true);
  });

  test("コメントは operationId だけでも指定でき、空の operationId は拒否する", () => {
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.syncOne", requestId: "r", key: { kind: "comment", ticketId: 905, operationId: "comment-new" },
    }).ok, true);
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.syncOne", requestId: "r", key: { kind: "comment", ticketId: 905, operationId: "" },
    }).ok, false);
  });

  test("unsynced.syncSelected は 1 件以上の有効なキー配列のみ受け入れる", () => {
    const valid = validateDashboardMessage({
      type: "unsynced.syncSelected",
      requestId: "r-bulk-sync",
      keys: [{ kind: "ticket", ticketId: 10 }, { kind: "newTicket", queueId: "q1" }],
    });
    assert.strictEqual(valid.ok, true);
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.syncSelected", requestId: "r-empty", keys: [],
    }).ok, false);
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.syncSelected", requestId: "r-bad", keys: [{ kind: "ticket", ticketId: 0 }],
    }).ok, false);
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.syncSelected",
      requestId: "r-over",
      keys: Array.from({ length: 501 }, (_, idx) => ({ kind: "ticket", ticketId: idx + 1 })),
    }).ok, false);
  });

  test("unsynced.discardSelected はキー配列と sha256 pendingItemIds を検証する", () => {
    const validId = "a".repeat(64);
    const valid = validateDashboardMessage({
      type: "unsynced.discardSelected",
      requestId: "r-bulk-discard",
      keys: [{ kind: "ticket", ticketId: 10 }],
      pendingItemIds: [validId],
    });
    assert.strictEqual(valid.ok, true);
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.discardSelected", requestId: "r-empty", keys: [], pendingItemIds: [],
    }).ok, false);
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.discardSelected", requestId: "r-bad-id", keys: [], pendingItemIds: ["not-sha256"],
    }).ok, false);
    assert.strictEqual(validateDashboardMessage({
      type: "unsynced.discardSelected", requestId: "r-bad-key", keys: [{ kind: "newTicket" }], pendingItemIds: [validId],
    }).ok, false);
  });
});

suite("Dashboard 検索要求の境界", () => {
  test("プロジェクト内・横断検索の範囲と文字列を検証する", () => {
    for (const scope of [{ kind: "all" }, { kind: "project", projectId: 42 }]) {
      const input = { type: "tickets.search", requestId: "search", query: "本文", scope };
      const result = validateDashboardMessage(input);
      assert.strictEqual(result.ok, true);
      if (result.ok) { assert.deepStrictEqual(result.request, input); }
    }
    for (const scope of [undefined, null, "all", {}, { kind: "all", projectId: 1 }, { kind: "project", projectId: 0 }, { kind: "project", projectId: "1" }, { kind: "project", projectId: Number.MAX_SAFE_INTEGER + 1 }]) {
      assert.strictEqual(validateDashboardMessage({ type: "tickets.search", requestId: "r", query: "x", scope }).ok, false);
    }
    assert.strictEqual(validateDashboardMessage({ type: "tickets.search", requestId: "r", query: 1, scope: { kind: "all" } }).ok, false);
  });

  test("範囲切替に添える検索文字列も検証する", () => {
    for (const type of ["project.select", "project.selectAll"]) {
      assert.strictEqual(validateDashboardMessage({ type, requestId: "r", projectId: 1, query: "入力中" }).ok, true);
      assert.strictEqual(validateDashboardMessage({ type, requestId: "r", projectId: 1, query: {} }).ok, false);
    }
  });
});
