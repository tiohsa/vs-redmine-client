import * as assert from "assert";
import { Ticket } from "../contracts/redmineTypes";
import {
  buildTicketDashboardNodes,
  buildTicketDetail,
  resolveTicketSyncState,
} from "../layers/extension-host/features/dashboard";
import { buildUnsyncedDashboardItems } from "../layers/extension-host/features/dashboard";
import {
  clearOfflineSyncQueueAsync,
  replaceOfflineSyncQueueAsync,
} from "../layers/extension-host/features/sync-core";
import {
  clearTicketDrafts,
  markDraftStatus,
  initializeTicketDraft,
  setTicketDraftContent,
} from "../layers/extension-host/features/sync-core";
import { createInMemoryDraftStorage } from "../layers/extension-host/features/sync-core";

const makeTicket = (overrides: Partial<Ticket> & { id: number }): Ticket => ({
  id: overrides.id,
  subject: overrides.subject ?? `Ticket #${overrides.id}`,
  projectId: overrides.projectId ?? 1,
  projectName: overrides.projectName,
  statusName: overrides.statusName,
  statusId: overrides.statusId,
  priorityName: overrides.priorityName,
  priorityId: overrides.priorityId,
  trackerName: overrides.trackerName,
  trackerId: overrides.trackerId,
  assigneeName: overrides.assigneeName,
  assigneeId: overrides.assigneeId,
  dueDate: overrides.dueDate,
  startDate: overrides.startDate,
  doneRatio: overrides.doneRatio,
  parentId: overrides.parentId,
  description: overrides.description,
});

suite("Dashboard ViewModel — チケット変換", () => {
  setup(async () => {
    await clearOfflineSyncQueueAsync();
    clearTicketDrafts();
    initializeDraftStoreForTests();
  });

  teardown(async () => {
    await clearOfflineSyncQueueAsync();
    clearTicketDrafts();
  });

  test("空リストは空配列を返す", async () => {
    const result = buildTicketDashboardNodes([]);
    assert.deepStrictEqual(result, []);
  });

  test("フラットなチケットをノードに変換する", async () => {
    const tickets = [makeTicket({ id: 1 }), makeTicket({ id: 2 })];
    const nodes = buildTicketDashboardNodes(tickets);
    assert.strictEqual(nodes.length, 2);
    assert.strictEqual(nodes[0].id, 1);
    assert.strictEqual(nodes[1].id, 2);
    assert.strictEqual(nodes[0].level, 0);
    assert.strictEqual(nodes[1].level, 0);
    assert.deepStrictEqual(nodes[0].children, []);
  });

  test("親子ツリー構造が保持される", async () => {
    const tickets = [
      makeTicket({ id: 1, subject: "Parent" }),
      makeTicket({ id: 2, subject: "Child", parentId: 1 }),
      makeTicket({ id: 3, subject: "Grandchild", parentId: 2 }),
    ];
    const nodes = buildTicketDashboardNodes(tickets);
    assert.strictEqual(nodes.length, 1, "ルートノードは1つ");
    assert.strictEqual(nodes[0].id, 1);
    assert.strictEqual(nodes[0].children.length, 1);
    assert.strictEqual(nodes[0].children[0].id, 2);
    assert.strictEqual(nodes[0].children[0].level, 1);
    assert.strictEqual(nodes[0].children[0].children[0].id, 3);
    assert.strictEqual(nodes[0].children[0].children[0].level, 2);
  });

  test("親が読み込まれていない子はルートに昇格する", async () => {
    const tickets = [
      makeTicket({ id: 2, subject: "Child", parentId: 99 }),
    ];
    const nodes = buildTicketDashboardNodes(tickets);
    assert.strictEqual(nodes.length, 1);
    assert.strictEqual(nodes[0].id, 2);
    assert.strictEqual(nodes[0].level, 0);
  });

  test("各フィールドが正しくマッピングされる", async () => {
    const tickets = [
      makeTicket({
        id: 10,
        subject: "Test",
        statusName: "In Progress",
        statusId: 2,
        priorityName: "High",
        priorityId: 3,
        trackerName: "Bug",
        trackerId: 1,
        assigneeName: "Alice",
        assigneeId: 42,
        dueDate: "2026-05-01",
        startDate: "2026-04-01",
      }),
    ];
    const node = buildTicketDashboardNodes(tickets)[0];
    assert.strictEqual(node.statusName, "In Progress");
    assert.strictEqual(node.statusId, 2);
    assert.strictEqual(node.priorityName, "High");
    assert.strictEqual(node.priorityId, 3);
    assert.strictEqual(node.trackerName, "Bug");
    assert.strictEqual(node.trackerId, 1);
    assert.strictEqual(node.assigneeName, "Alice");
    assert.strictEqual(node.assigneeId, 42);
    assert.strictEqual(node.dueDate, "2026-05-01");
    assert.strictEqual(node.startDate, "2026-04-01");
  });

  test("doneRatio (0, 50, 100, undefined) が DashboardTicketNode に保持される", async () => {
    const tickets = [
      makeTicket({ id: 1, doneRatio: 0 }),
      makeTicket({ id: 2, doneRatio: 50 }),
      makeTicket({ id: 3, doneRatio: 100, parentId: 2 }),
      makeTicket({ id: 4 }),
    ];
    const nodes = buildTicketDashboardNodes(tickets);
    assert.strictEqual(nodes.length, 3);
    assert.strictEqual(nodes[0].doneRatio, 0);
    assert.strictEqual(nodes[1].doneRatio, 50);
    assert.strictEqual(nodes[1].children[0].doneRatio, 100);
    assert.strictEqual(nodes[2].doneRatio, undefined);
  });

  test("ローカル下書きの done_ratio が DashboardTicketNode にライブオーバーレイされる", async () => {
    initializeTicketDraft(
      10,
      "Initial subject",
      "desc",
      {
        tracker: "Bug",
        priority: "High",
        status: "In Progress",
        due_date: "",
        done_ratio: 20,
      },
      "",
    );
    setTicketDraftContent(10, {
      subject: "Updated subject",
      description: "desc",
      metadata: {
        tracker: "Bug",
        priority: "High",
        status: "In Progress",
        due_date: "",
        done_ratio: 70,
      },
    });
    markDraftStatus(10, "Dirty");
    const nodes = buildTicketDashboardNodes([makeTicket({ id: 10, doneRatio: 20 })]);
    assert.strictEqual(nodes.length, 1);
    assert.strictEqual(nodes[0].doneRatio, 70);
  });

  test("buildTicketDetail でチケット詳細を変換する", async () => {
    const ticket = makeTicket({
      id: 5,
      subject: "Detail test",
      description: "Some description",
      projectName: "Sample Project",
      statusName: "Open",
      priorityName: "Normal",
      startDate: "2026-04-01",
      parentId: 3,
    });
    const detail = buildTicketDetail(ticket, [makeTicket({ id: 3, subject: "Parent issue" }), ticket]);
    assert.strictEqual(detail.id, 5);
    assert.strictEqual(detail.subject, "Detail test");
    assert.strictEqual(detail.description, "Some description");
    assert.strictEqual(detail.statusName, "Open");
    assert.strictEqual(detail.priorityName, "Normal");
    assert.strictEqual(detail.startDate, "2026-04-01");
    assert.strictEqual(detail.projectName, "Sample Project");
    assert.strictEqual(detail.parentId, 3);
    assert.strictEqual(detail.parentSubject, "Parent issue");
  });
});

suite("Dashboard ViewModel — 同期状態解決", () => {
  setup(async () => {
    await clearOfflineSyncQueueAsync();
    clearTicketDrafts();
    initializeDraftStoreForTests();
  });

  teardown(async () => {
    await clearOfflineSyncQueueAsync();
    clearTicketDrafts();
  });

  test("ドラフトなし・キューなしは Synced を返す", async () => {
    assert.strictEqual(resolveTicketSyncState(1), "Synced");
  });

  test("ドラフトが Dirty のとき Dirty を返す", async () => {
    setupDraft(10, "Dirty");
    assert.strictEqual(resolveTicketSyncState(10), "Dirty");
  });

  test("ドラフトが Failed のとき Failed を返す", async () => {
    setupDraft(11, "Failed");
    assert.strictEqual(resolveTicketSyncState(11), "Failed");
  });

  test("ドラフトが Conflict のとき Conflict を返す", async () => {
    setupDraft(12, "Conflict");
    assert.strictEqual(resolveTicketSyncState(12), "Conflict");
  });

  test("ドラフトが Syncing のとき Syncing を返す", async () => {
    setupDraft(13, "Syncing");
    assert.strictEqual(resolveTicketSyncState(13), "Syncing");
  });

  test("オフラインキューに積まれているとき Queued を返す", async () => {
    await replaceOfflineSyncQueueAsync({
      tickets: new Map([[20, { ticketId: 20 } as never]]),
      comments: [],
      newTickets: [],
    });
    assert.strictEqual(resolveTicketSyncState(20), "Queued");
  });

  test("ドラフトが存在するときはキューより優先される", async () => {
    setupDraft(21, "Failed");
    await replaceOfflineSyncQueueAsync({
      tickets: new Map([[21, { ticketId: 21 } as never]]),
      comments: [],
      newTickets: [],
    });
    assert.strictEqual(resolveTicketSyncState(21), "Failed");
  });

  test("buildTicketDashboardNodes で syncState がノードに反映される", async () => {
    setupDraft(100, "Dirty");
    const tickets = [makeTicket({ id: 100 })];
    const nodes = buildTicketDashboardNodes(tickets);
    assert.strictEqual(nodes[0].syncState, "Dirty");
  });
});

suite("Dashboard ViewModel — 未同期アイテム変換", () => {
  setup(async () => {
    await clearOfflineSyncQueueAsync();
  });

  teardown(async () => {
    await clearOfflineSyncQueueAsync();
  });

  test("キューが空のとき空配列を返す", async () => {
    const items = buildUnsyncedDashboardItems();
    assert.deepStrictEqual(items, []);
  });

  test("チケット更新が変換される", async () => {
    await replaceOfflineSyncQueueAsync({
      tickets: new Map([[5, { ticketId: 5 } as never]]),
      comments: [],
      newTickets: [],
    });
    const items = buildUnsyncedDashboardItems();
    assert.strictEqual(items.length, 1);
    assert.strictEqual(items[0].key.kind, "ticket");
    assert.strictEqual(items[0].key.ticketId, 5);
  });

  test("新規チケットが変換される", async () => {
    await replaceOfflineSyncQueueAsync({
      tickets: new Map(),
      comments: [],
      newTickets: [{ queueId: "test-q1", documentUri: "file:///new.md", projectId: 1, content: "" }],
    });
    const items = buildUnsyncedDashboardItems();
    assert.strictEqual(items.length, 1);
    assert.strictEqual(items[0].key.kind, "newTicket");
    assert.strictEqual(items[0].key.queueId, "test-q1");
    assert.strictEqual(items[0].key.documentUri, "file:///new.md");
  });

  test("URI なしの新規チケットも queueId で個別識別できる", async () => {
    await replaceOfflineSyncQueueAsync({
      tickets: new Map(),
      comments: [],
      newTickets: [
        { queueId: "test-q-a", projectId: 1, content: "A" },
        { queueId: "test-q-b", projectId: 1, content: "B" },
      ],
    });
    const items = buildUnsyncedDashboardItems();
    assert.deepStrictEqual(
      items.map((item) => item.key.kind === "newTicket" ? item.key.queueId : undefined),
      ["test-q-a", "test-q-b"],
    );
  });

  test("remote checkpoint を持つitemの破棄を拒否する", async () => {
    await replaceOfflineSyncQueueAsync({
      tickets: new Map([[6, {
        ticketId: 6,
        phase: "reconciliation_pending",
        documentUri: "file:///ticket-6.md",
      } as never]]),
      comments: [],
      newTickets: [],
    });

    const item = buildUnsyncedDashboardItems()[0];

    assert.strictEqual(item.lifecycle, "recovery_pending");
    assert.strictEqual(item.canDiscard, false);
    assert.strictEqual(item.canSync, true);
    assert.strictEqual(item.documentUri, "file:///ticket-6.md");
  });

  test("コメント更新が変換される", async () => {
    await replaceOfflineSyncQueueAsync({
      tickets: new Map(),
      comments: [
        {
          ticketId: 7,
          commentId: 42,
          documentUri: "file:///comment.md",
          body: "test",
        },
      ],
      newTickets: [],
    });
    const items = buildUnsyncedDashboardItems();
    assert.strictEqual(items.length, 1);
    assert.strictEqual(items[0].key.kind, "comment");
    assert.strictEqual(items[0].key.ticketId, 7);
    assert.strictEqual(items[0].key.commentId, 42);
  });

  test("複数種類の未同期アイテムを合算する", async () => {
    await replaceOfflineSyncQueueAsync({
      tickets: new Map([[1, { ticketId: 1 } as never], [2, { ticketId: 2 } as never]]),
      comments: [{ ticketId: 3, commentId: 10, documentUri: "file:///c.md", body: "" }],
      newTickets: [{ queueId: "test-q2", documentUri: "file:///n.md", projectId: 2, content: "" }],
    });
    const items = buildUnsyncedDashboardItems();
    assert.strictEqual(items.length, 4);
  });
});

// ── テスト用ヘルパー ────────────────────────────────────────────────────────

function initializeDraftStoreForTests(): void {
  const { initializeDraftStore } = require("../layers/extension-host/features/sync-core");
  initializeDraftStore(createInMemoryDraftStorage());
}

function setupDraft(
  ticketId: number,
  status: import("../layers/extension-host/features/sync-core").TicketDraftStatus,
): void {
  initializeTicketDraft(
    ticketId,
    "subject",
    "desc",
    {
      tracker: "Bug",
      priority: "Normal",
      status: "New",
      due_date: "",
    },
    "",
  );
  markDraftStatus(ticketId, status);
}
