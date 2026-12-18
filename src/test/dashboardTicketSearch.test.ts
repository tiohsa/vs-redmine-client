import * as assert from "assert";
import { DashboardStateStore } from "../layers/extension-host/features/dashboard";
import { DashboardTicketService } from "../layers/extension-host/features/dashboard";
import type { IssuesListInput, IssuesListResult } from "../layers/extension-host/features/redmine-api";
import type { Ticket } from "../contracts/redmineTypes";
import type { DashboardServiceContext } from "../layers/extension-host/features/dashboard";
import { DEFAULT_TICKET_LIST_SETTINGS } from "../layers/extension-host/features/ticket-workspace";
import { getCurrentConnectionScope } from "../layers/extension-host/features/connection";
import { clearTicketDraft, initializeTicketDraft, markDraftStatus, setTicketDraftContent } from "../layers/extension-host/features/sync-core";

const makeTicket = (id: number, subject: string): Ticket => ({
  id,
  subject,
  projectId: 1,
  projectName: "Project",
});

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const makeContext = (store: DashboardStateStore): DashboardServiceContext => ({
  store,
  notifyOperationStarted: () => undefined,
  notifySuccess: () => undefined,
  notifyError: () => undefined,
  notifyToast: () => undefined,
  onTicketsRefreshed: () => undefined,
});

suite("DashboardTicketService all-project search", () => {
  test("日付順の変更は取得済みのツリーと検索結果に反映し再取得しない", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [];
    let total = 0;
    let requests = 0;
    const settings = structuredClone(DEFAULT_TICKET_LIST_SETTINGS);
    settings.filters.statusIds = [1];
    const data: Ticket[] = [
      { ...makeTicket(1, "root"), statusId: 1, dueDate: "2026-02-01", startDate: "2025-01-01" },
      { ...makeTicket(2, "root"), statusId: 1, dueDate: "2026-01-01", startDate: "2025-02-01" },
      { ...makeTicket(3, "child"), statusId: 1, parentId: 1, dueDate: "2026-03-01" },
      { ...makeTicket(4, "child"), statusId: 1, parentId: 1, dueDate: "2026-01-01" },
      { ...makeTicket(5, "filtered"), statusId: 2, dueDate: "2024-01-01" },
    ];
    const service = new DashboardTicketService({
      context: makeContext(store), getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets, setTickets: value => { tickets = value; },
      getTotalCount: () => total, setTotalCount: value => { total = value; },
      getSettings: () => settings, loadComments: async () => undefined, refreshUnsynced: () => undefined,
      listIssues: async input => { requests++; return { tickets: data, totalCount: data.length, limit: input.limit, offset: input.offset }; },
    });
    await service.loadTickets();
    settings.sort = { field: "dueDate", direction: "asc" };
    service.pushTickets();
    assert.deepStrictEqual(store.getState().tickets.map(ticket => ticket.id), [2, 1]);
    assert.deepStrictEqual(store.getState().tickets[1].children.map(ticket => ticket.id), [4, 3]);
    settings.sort = { field: "startDate", direction: "asc" };
    service.pushTickets();
    assert.deepStrictEqual(store.getState().tickets.map(ticket => ticket.id), [1, 2]);
    assert.strictEqual(requests, 1);
    await service.searchTickets("1");
    const afterSearch = requests;
    settings.sort = { field: "dueDate", direction: "asc" };
    service.pushTickets();
    assert.deepStrictEqual(store.getState().tickets.map(ticket => ticket.id), [1, 2, 4, 3]);
    assert.ok(store.getState().tickets.every(ticket => ticket.level === 0));
    assert.strictEqual(requests, afterSearch);
  });

  test("未選択時の全プロジェクト検索で件名検索とID検索をマージする", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [];
    let totalCount = 0;
    const inputs: IssuesListInput[] = [];
    const subjectTicket = makeTicket(20, "login 123 bug");
    const idTicket = makeTicket(123, "Direct ID match");

    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => undefined,
      getTickets: () => tickets,
      setTickets: (next) => {
        tickets = next;
      },
      getTotalCount: () => totalCount,
      setTotalCount: (next) => {
        totalCount = next;
      },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async (input): Promise<IssuesListResult> => {
        inputs.push(input);
        return { tickets: input.issueIds ? [idTicket] : [subjectTicket], totalCount: 1, limit: input.limit, offset: input.offset };
      },
    });

    await service.searchAllProjects("123");

    assert.strictEqual(inputs.length, 3);
    assert.strictEqual(inputs[0].projectId, undefined);
    assert.strictEqual(inputs[0].subjectQuery, "123");
    assert.deepStrictEqual(tickets.map((ticket) => ticket.id), [123, 20]);
    assert.strictEqual(totalCount, 2);
    assert.strictEqual(store.getState().loading.tickets, false);
  });

  test("未選択状態での空検索は全プロジェクトの通常一覧を取得する", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [makeTicket(1, "old")];
    let totalCount = 1;
    const inputs: IssuesListInput[] = [];

    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => undefined,
      getTickets: () => tickets,
      setTickets: (next) => {
        tickets = next;
      },
      getTotalCount: () => totalCount,
      setTotalCount: (next) => {
        totalCount = next;
      },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async (input): Promise<IssuesListResult> => {
        inputs.push(input);
        return {
          tickets: [makeTicket(5, "all-projects-first")],
          totalCount: 2,
          limit: input.limit,
          offset: input.offset,
          nextOffset: input.offset + 1,
        };
      },
    });

    await service.searchAllProjects("  ");

    assert.strictEqual(inputs.length, 1);
    assert.strictEqual(inputs[0].projectId, undefined);
    assert.strictEqual(inputs[0].includeChildProjects, true);
    assert.strictEqual(inputs[0].subjectQuery, undefined);
    assert.deepStrictEqual(tickets.map((ticket) => ticket.id), [5]);
    assert.strictEqual(totalCount, 2);
    assert.strictEqual(store.getState().hasMoreTickets, true);
    assert.strictEqual(store.getState().selectedProject, undefined);

    await service.loadMoreTickets();
    assert.strictEqual(inputs.length, 2);
    assert.strictEqual(inputs[1].projectId, undefined);
    assert.strictEqual(inputs[1].offset, 1);
  });

  test("後続の件名検索ページに直接IDが現れたら件数が収束し、再試行成功でエラーを消す", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [];
    let totalCount = 0;
    const inputs: IssuesListInput[] = [];
    const idTicket = makeTicket(123, "123 match");
    const nextPage = deferred<IssuesListResult>();
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => undefined,
      getTickets: () => tickets,
      setTickets: (next) => { tickets = next; },
      getTotalCount: () => totalCount,
      setTotalCount: (next) => { totalCount = next; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async (input) => {
        if (input.issueIds) { return { tickets: [idTicket], totalCount: 1, limit: 50, offset: 0 }; }
        if (input.descriptionQuery) { return { tickets: [], totalCount: 0, limit: 50, offset: 0 }; }
        inputs.push(input);
        if (inputs.length === 1) {
          return { tickets: [makeTicket(20, "123 subject")], totalCount: 3, limit: 50, offset: 0 };
        }
        if (inputs.length === 2) { throw new Error("temporary"); }
        return nextPage.promise;
      },
    });

    await service.searchAllProjects("123");
    assert.strictEqual(totalCount, 3);
    await service.loadMoreTickets();
    assert.match(store.getState().errors.moreTickets ?? "", /temporary/);
    const retry = service.loadMoreTickets();
    assert.strictEqual(service.loadMoreTickets(), retry);
    nextPage.resolve({ tickets: [idTicket, makeTicket(30, "123 last")], totalCount: 3, limit: 50, offset: 1 });
    await retry;

    assert.deepStrictEqual(inputs.map((input) => input.offset), [0, 1, 1]);
    assert.deepStrictEqual(tickets.map((ticket) => ticket.id), [123, 30, 20]);
    assert.strictEqual(tickets.length, totalCount);
    assert.strictEqual(store.getState().loadedTicketCount, store.getState().totalTicketCount);
    assert.strictEqual(store.getState().errors.tickets, undefined);
    await service.loadMoreTickets();
    assert.strictEqual(inputs.length, 3, "全件取得後は追加のHTTP要求を行わない");
  });

  test("古いプロジェクトのレスポンスが最新プロジェクトを上書きしない", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [];
    let totalCount = 0;
    let projectId = 1;
    const projectA = deferred<IssuesListResult>();
    const projectB = deferred<IssuesListResult>();
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: projectId, name: `Project ${projectId}` }),
      getTickets: () => tickets,
      setTickets: (next) => { tickets = next; },
      getTotalCount: () => totalCount,
      setTotalCount: (next) => { totalCount = next; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: (input) => input.projectId === 1 ? projectA.promise : projectB.promise,
    });

    const loadA = service.loadTickets();
    projectId = 2;
    const loadB = service.loadTickets();
    projectB.resolve({ tickets: [makeTicket(2, "B")], totalCount: 1, limit: 50, offset: 0 });
    await loadB;
    projectA.resolve({ tickets: [makeTicket(1, "A")], totalCount: 1, limit: 50, offset: 0 });
    await loadA;

    assert.deepStrictEqual(tickets.map((ticket) => ticket.id), [2]);
    assert.deepStrictEqual(store.getState().tickets.map((ticket) => ticket.id), [2]);
    assert.strictEqual(store.getState().loading.tickets, false);
    assert.strictEqual(store.getState().errors.tickets, undefined);
  });

  test("古い全プロジェクト検索のレスポンスが最新検索を上書きしない", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [];
    let totalCount = 0;
    const oldSearch = deferred<IssuesListResult>();
    const newSearch = deferred<IssuesListResult>();
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => undefined,
      getTickets: () => tickets,
      setTickets: (next) => { tickets = next; },
      getTotalCount: () => totalCount,
      setTotalCount: (next) => { totalCount = next; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: (input) => (input.subjectQuery ?? input.descriptionQuery) === "old" ? oldSearch.promise : newSearch.promise,
    });

    const first = service.searchAllProjects("old");
    const second = service.searchAllProjects("new");
    newSearch.resolve({ tickets: [makeTicket(2, "new")], totalCount: 1, limit: 50, offset: 0 });
    await second;
    oldSearch.resolve({ tickets: [makeTicket(1, "old")], totalCount: 1, limit: 50, offset: 0 });
    await first;

    assert.deepStrictEqual(tickets.map((ticket) => ticket.id), [2]);
    assert.deepStrictEqual(store.getState().tickets.map((ticket) => ticket.id), [2]);
    assert.strictEqual(store.getState().loading.tickets, false);
  });

  test("追加読み込みの連打は同一ページを1回だけ取得して1回だけ追加する", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [makeTicket(1, "first")];
    let totalCount = 2;
    const nextPage = deferred<IssuesListResult>();
    const inputs: IssuesListInput[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets,
      setTickets: (next) => { tickets = next; },
      getTotalCount: () => totalCount,
      setTotalCount: (next) => { totalCount = next; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: (input) => {
        inputs.push(input);
        return nextPage.promise;
      },
    });

    const first = service.loadMoreTickets();
    const second = service.loadMoreTickets();
    assert.strictEqual(first, second);
    assert.strictEqual(inputs.length, 1);
    assert.strictEqual(inputs[0].offset, 1);

    nextPage.resolve({ tickets: [makeTicket(2, "second")], totalCount: 2, limit: 50, offset: 1 });
    await Promise.all([first, second]);

    assert.deepStrictEqual(tickets.map((ticket) => ticket.id), [1, 2]);
  });

  test("追加読み込み失敗後は同じページを再試行できる", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [makeTicket(1, "first")];
    let totalCount = 2;
    let calls = 0;
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets,
      setTickets: (next) => { tickets = next; },
      getTotalCount: () => totalCount,
      setTotalCount: (next) => { totalCount = next; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async (input) => {
        calls++;
        if (calls === 1) {
          throw new Error("temporary");
        }
        return { tickets: [makeTicket(2, "second")], totalCount: 2, limit: 50, offset: input.offset };
      },
    });

    await service.loadMoreTickets();
    assert.match(store.getState().errors.moreTickets ?? "", /temporary/);
    await service.loadMoreTickets();

    assert.strictEqual(calls, 2);
    assert.deepStrictEqual(tickets.map((ticket) => ticket.id), [1, 2]);
    assert.strictEqual(store.getState().errors.tickets, undefined);
  });

  test("接続世代の変更後に返った旧ページは反映しない", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [makeTicket(1, "old")];
    let totalCount = 2;
    const oldPage = deferred<IssuesListResult>();
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets,
      setTickets: (next) => { tickets = next; },
      getTotalCount: () => totalCount,
      setTotalCount: (next) => { totalCount = next; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: () => oldPage.promise,
    });

    const load = service.loadMoreTickets();
    service.invalidate();
    tickets = [];
    totalCount = 0;
    oldPage.resolve({ tickets: [makeTicket(2, "stale")], totalCount: 2, limit: 50, offset: 1 });
    await load;

    assert.deepStrictEqual(tickets, []);
    assert.strictEqual(totalCount, 0);
  });
  test("プロジェクト一覧は重複排除後もAPI取得位置を進める", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [];
    let totalCount = 0;
    const offsets: number[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store), getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets, setTickets: (next) => { tickets = next; },
      getTotalCount: () => totalCount, setTotalCount: (next) => { totalCount = next; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS, loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async (input) => {
        offsets.push(input.offset);
        const ids = input.offset === 0 ? [1, 2] : input.offset === 2 ? [2, 3] : [4];
        return { tickets: ids.map((id) => makeTicket(id, String(id))), totalCount: 5, offset: input.offset, limit: 2 };
      },
    });
    await service.loadTickets();
    assert.strictEqual(store.getState().hasMoreTickets, true);
    await service.loadMoreTickets();
    await service.loadMoreTickets();
    await service.loadMoreTickets();
    assert.strictEqual(store.getState().hasMoreTickets, false);
    assert.strictEqual(store.getState().loadedTicketCount, 4);
    assert.strictEqual(store.getState().totalTicketCount, 5);
    assert.deepStrictEqual(offsets, [0, 2, 4]);
    assert.deepStrictEqual(tickets.map((ticket) => ticket.id), [1, 2, 3, 4]);
  });

  test("プロジェクト一覧の件数変化を検出したら先頭から再取得する", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [];
    let totalCount = 0;
    const offsets: number[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store), getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets, setTickets: (next) => { tickets = next; },
      getTotalCount: () => totalCount, setTotalCount: (next) => { totalCount = next; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS, loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async (input) => {
        offsets.push(input.offset);
        return { tickets: [makeTicket(offsets.length === 1 ? 1 : 2, "Ticket")], totalCount: offsets.length === 1 ? 3 : 2, offset: input.offset, limit: 1 };
      },
    });
    await service.loadTickets();
    await service.loadMoreTickets();
    assert.deepStrictEqual(offsets, [0, 1, 0]);
    assert.deepStrictEqual(tickets.map((ticket) => ticket.id), [2]);
  });

});

const searchFixture = (listIssues: (input: IssuesListInput) => Promise<IssuesListResult>) => {
  const store = new DashboardStateStore();
  let tickets: Ticket[] = [];
  let total = 0;
  let project: { id: number; name: string } | undefined;
  const service = new DashboardTicketService({
    context: makeContext(store), getResolvedProject: () => project,
    getTickets: () => tickets, setTickets: value => { tickets = value; },
    getTotalCount: () => total, setTotalCount: value => { total = value; },
    getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
    loadComments: async () => undefined, refreshUnsynced: () => undefined, listIssues,
  });
  return { service, store, setProject: (id?: number) => { project = id === undefined ? undefined : { id, name: `Project ${id}` }; } };
};
const page = (tickets: Ticket[], totalCount = tickets.length, offset = 0): IssuesListResult => ({ tickets, totalCount, offset, limit: 50 });

suite("Dashboard 共通検索", () => {
  test("本文だけの一致を含め、件名・本文・親子の結果を各1回表示する", async () => {
    const fixture = searchFixture(async input => input.subjectQuery
      ? page([makeTicket(1, "検索"), makeTicket(2, "検索")])
      : page([{ ...makeTicket(3, "本文だけ"), description: "検索", parentId: 1 }, makeTicket(2, "検索")]));
    await fixture.service.searchTickets("検索");
    const state = fixture.store.getState();
    assert.deepStrictEqual(state.tickets.map(ticket => ticket.id), [3, 2, 1]);
    assert.ok(state.tickets.every(ticket => ticket.level === 0 && ticket.children.length === 0));
    assert.strictEqual(state.loadedTicketCount, 3);
    assert.strictEqual(state.hasMoreTickets, false);
  });

  test("件名と本文は独立したoffsetで読み込み、ページ間でも重複しない", async () => {
    const inputs: IssuesListInput[] = [];
    const fixture = searchFixture(async input => {
      inputs.push(input);
      if (input.subjectQuery) { return input.offset === 0 ? page([makeTicket(1, "A")], 2) : page([makeTicket(2, "B")], 2, 1); }
      return input.offset === 0 ? page([makeTicket(1, "A"), makeTicket(3, "C")], 3) : page([makeTicket(2, "B")], 3, 2);
    });
    await fixture.service.searchTickets("a");
    assert.strictEqual(fixture.store.getState().hasMoreTickets, true);
    await fixture.service.loadMoreTickets();
    assert.deepStrictEqual(inputs.map(input => input.offset), [0, 0, 1, 2]);
    assert.deepStrictEqual(fixture.store.getState().tickets.map(ticket => ticket.id), [3, 2, 1]);
    assert.strictEqual(fixture.store.getState().hasMoreTickets, false);
  });

  test("#付き番号は範囲付きの番号検索だけを行い、通常番号は文章検索も統合する", async () => {
    const inputs: IssuesListInput[] = [];
    const fixture = searchFixture(async input => {
      inputs.push(input);
      return input.issueIds ? page([makeTicket(123, "直接一致")]) : page([makeTicket(1, "123")]);
    });
    fixture.setProject(1);
    await fixture.service.searchTickets(" #123 ", { kind: "project", projectId: 1 });
    assert.strictEqual(inputs.length, 1);
    assert.deepStrictEqual(inputs[0].issueIds, [123]);
    assert.strictEqual(inputs[0].projectId, 1);
    assert.deepStrictEqual(fixture.store.getState().tickets.map(ticket => ticket.id), [123]);
    await fixture.service.searchTickets("123");
    assert.strictEqual(inputs.length, 4);
    assert.deepStrictEqual(fixture.store.getState().tickets.map(ticket => ticket.id), [123, 1]);
  });

  test("検索範囲外の番号・閲覧できない番号は0件として扱う", async () => {
    const fixture = searchFixture(async input => {
      assert.strictEqual(input.projectId, 2);
      assert.deepStrictEqual(input.issueIds, [123]);
      return page([]);
    });
    fixture.setProject(2);
    await fixture.service.searchTickets("#123");
    assert.deepStrictEqual(fixture.store.getState().tickets, []);
    assert.strictEqual(fixture.store.getState().errors.tickets, undefined);
  });

  test("更新・プロジェクト切替でも検索文字列を保持し、空検索は通常一覧へ戻る", async () => {
    const inputs: IssuesListInput[] = [];
    const fixture = searchFixture(async input => { inputs.push(input); return page([makeTicket(1, "result")]); });
    await fixture.service.searchTickets("文章");
    fixture.setProject(2);
    fixture.service.invalidate(false);
    await fixture.service.loadTickets();
    await fixture.service.loadTickets();
    assert.ok(inputs.slice(2).every(input => input.projectId === 2 && (input.subjectQuery ?? input.descriptionQuery) === "文章"));
    await fixture.service.searchTickets("");
    assert.strictEqual(inputs.at(-1)?.projectId, 2);
    assert.strictEqual(inputs.at(-1)?.subjectQuery, undefined);
    assert.strictEqual(fixture.store.getState().ticketSearch?.query, "");
    fixture.setProject();
    await fixture.service.searchTickets(" ");
    assert.strictEqual(inputs.at(-1)?.projectId, undefined);
    assert.strictEqual(inputs.at(-1)?.subjectQuery, undefined);
    assert.deepStrictEqual(fixture.store.getState().tickets.map(ticket => ticket.id), [1]);
  });

  test("一方の検索の失敗を0件扱いせず、両方のoffsetを維持して再試行する", async () => {
    let fail = true;
    const inputs: IssuesListInput[] = [];
    const fixture = searchFixture(async input => {
      inputs.push(input);
      if (input.offset === 0) { return page([makeTicket(1, "A")], 2); }
      if (input.descriptionQuery && fail) { throw new Error("本文検索失敗"); }
      return page([makeTicket(2, "B")], 2, 1);
    });
    await fixture.service.searchTickets("a");
    await fixture.service.loadMoreTickets();
    assert.match(fixture.store.getState().errors.moreTickets ?? "", /本文検索失敗/);
    assert.strictEqual(fixture.store.getState().loadedTicketCount, 1);
    fail = false;
    await fixture.service.loadMoreTickets();
    assert.deepStrictEqual(inputs.map(input => input.offset), [0, 0, 1, 1, 1, 1]);
    assert.strictEqual(fixture.store.getState().loadedTicketCount, 2);
    assert.strictEqual(fixture.store.getState().errors.tickets, undefined);
  });

  test("古い範囲の要求と接続切替前の検索応答を反映しない", async () => {
    const response = deferred<IssuesListResult>();
    let calls = 0;
    const fixture = searchFixture(async input => {
      calls++;
      return (input.subjectQuery || input.descriptionQuery) ? response.promise : page([]);
    });
    fixture.setProject(2);
    await fixture.service.searchTickets("stale", { kind: "project", projectId: 1 });
    assert.strictEqual(calls, 0);
    const pending = fixture.service.searchTickets("old");
    fixture.service.invalidate();
    fixture.setProject();
    await fixture.service.loadTickets();
    response.resolve(page([makeTicket(1, "old")]));
    await pending;
    assert.deepStrictEqual(fixture.store.getState().tickets, []);
    assert.strictEqual(fixture.store.getState().ticketSearch?.query, "");
  });

  test("クイックフィルターと詳細フィルターを通常一覧・検索APIクエリへ反映する", async () => {
    const store = new DashboardStateStore();
    store.update({
      currentUserId: 7,
      metadataOptions: {
        trackers: [{ id: 1, name: "Bug" }],
        priorities: [{ id: 3, name: "High" }, { id: 2, name: "Normal" }],
        statuses: [{ id: 1, name: "New", isClosed: false }],
      },
    });
    const settings = structuredClone(DEFAULT_TICKET_LIST_SETTINGS);
    settings.filters.trackerIds = [1];
    let tickets: Ticket[] = [];
    let total = 0;
    const inputs: IssuesListInput[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets,
      setTickets: value => { tickets = value; },
      getTotalCount: () => total,
      setTotalCount: value => { total = value; },
      getSettings: () => settings,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async input => {
        inputs.push(input);
        return page([makeTicket(10, "Open high mine")]);
      },
    });

    await service.setQuickFiltersAndReload(["open", "mine", "high", "overdue"]);
    assert.strictEqual(inputs.length, 1);
    assert.strictEqual(inputs[0].statusFilter, "open");
    assert.deepStrictEqual(inputs[0].priorityIds, [3]);
    assert.deepStrictEqual(inputs[0].trackerIds, [1]);
    assert.deepStrictEqual(inputs[0].assigneeFilter, { mode: "me" });
    assert.match(inputs[0].dueDateBefore ?? "", /^\d{4}-\d{2}-\d{2}$/);

    await service.searchTickets("検索語");
    const searchInputs = inputs.slice(1);
    assert.ok(searchInputs.length >= 2);
    assert.ok(searchInputs.every(input => input.statusFilter === "open"));
    assert.ok(searchInputs.every(input => input.priorityIds?.[0] === 3));
  });

  test("トラッカー名・担当者名の検索はプロジェクトと全プロジェクトの両方でサーバー問い合わせし統合する", async () => {
    const store = new DashboardStateStore();
    store.update({
      metadataOptions: {
        trackers: [{ id: 5, name: "Feature" }],
        priorities: [],
        statuses: [],
      },
    });
    let tickets: Ticket[] = [];
    let total = 0;
    let project: { id: number; name: string } | undefined = { id: 1, name: "Project 1" };
    const inputs: IssuesListInput[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => project,
      getTickets: () => tickets,
      setTickets: value => { tickets = value; },
      getTotalCount: () => total,
      setTotalCount: value => { total = value; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listProjectMembers: async () => [{ id: 42, name: "Taro Sato" }],
      listIssues: async input => {
        inputs.push(input);
        if (input.trackerIds?.includes(5)) {
          return page([{ ...makeTicket(80, "UI"), trackerId: 5, trackerName: "Feature" }]);
        }
        if (input.assigneeFilter && "ids" in input.assigneeFilter && input.assigneeFilter.ids.includes(42)) {
          return page([{ ...makeTicket(90, "Assigned"), assigneeId: 42, assigneeName: "Taro Sato" }]);
        }
        return page([]);
      },
    });

    await service.loadTickets();
    await new Promise(resolve => setTimeout(resolve, 0));

    await service.searchTickets("Feature");
    assert.ok(inputs.some(input => input.trackerIds?.includes(5)));
    assert.deepStrictEqual(store.getState().tickets.map(ticket => ticket.id), [80]);

    project = undefined;
    await service.searchAllProjects("Taro");
    assert.ok(inputs.some(input => input.projectId === undefined && input.assigneeFilter && "ids" in input.assigneeFilter && input.assigneeFilter.ids.includes(42)));
    assert.deepStrictEqual(store.getState().tickets.map(ticket => ticket.id), [90]);
  });

  test("loadMoreTickets で件数変化を検出しても2ページ目以降の読み込み幅を維持して再同期する", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [];
    let total = 0;
    const inputs: IssuesListInput[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets,
      setTickets: value => { tickets = value; },
      getTotalCount: () => total,
      setTotalCount: value => { total = value; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async input => {
        inputs.push(input);
        if (inputs.length === 1) {
          return { tickets: Array.from({ length: 50 }, (_, idx) => makeTicket(100 - idx, `T${idx}`)), totalCount: 120, offset: 0, limit: 50 };
        }
        if (inputs.length === 2) {
          return { tickets: Array.from({ length: 50 }, (_, idx) => makeTicket(50 - idx, `T${idx + 50}`)), totalCount: 120, offset: 50, limit: 50 };
        }
        if (inputs.length === 3) {
          return { tickets: [makeTicket(1, "Last")], totalCount: 121, offset: 100, limit: 50 };
        }
        return { tickets: Array.from({ length: input.limit }, (_, idx) => makeTicket(121 - idx, `Synced${idx}`)), totalCount: 121, offset: 0, limit: input.limit };
      },
    });

    await service.loadTickets();
    await service.loadMoreTickets();
    assert.strictEqual(tickets.length, 100);
    await service.loadMoreTickets();
    assert.strictEqual(inputs[3].offset, 0);
    assert.ok(inputs[3].limit >= 101, "読み込み済み2ページ分以上のlimitで再同期すること");
    assert.ok(tickets.length >= 101, "2ページ目以降の表示が失われないこと");
  });

  test("検索中も ensureTicketIds の補完を受け付け、検索不一致チケットは混入させず totalCount 下限を保つ", async () => {
    const inputs: IssuesListInput[] = [];
    const fixtureObj = searchFixture(async input => {
      inputs.push(input);
      if (input.issueIds?.includes(777)) {
        return page([makeTicket(777, "既存の新規チケット"), makeTicket(778, "無関係な件名")]);
      }
      return page(Array.from({ length: 50 }, (_, idx) => makeTicket(100 - idx, `既存 ${idx}`)), 80, 0);
    });
    fixtureObj.setProject(1);
    await fixtureObj.service.searchTickets("既存");
    await fixtureObj.service.loadTickets(false, { ensureTicketIds: [777, 778] });
    const ids = fixtureObj.store.getState().tickets.map(ticket => ticket.id);
    assert.ok(ids.includes(777), "検索語に一致する補完チケットは追加されること");
    assert.ok(!ids.includes(778), "検索語に一致しない補完チケットは混入しないこと");
    assert.strictEqual(fixtureObj.store.getState().hasMoreTickets, true);
    assert.strictEqual(fixtureObj.store.getState().totalTicketCount, 80);
  });

  test("接続切替をまたぐ旧プロジェクトメンバー応答は新接続の担当者候補と検索へ混入しない", async () => {
    const store = new DashboardStateStore();
    const pendingMembers = deferred<Array<{ id: number; name: string }>>();
    let tickets: Ticket[] = [];
    let total = 0;
    let memberCalls = 0;
    const inputs: IssuesListInput[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: 1, name: "Project 1" }),
      getTickets: () => tickets,
      setTickets: value => { tickets = value; },
      getTotalCount: () => total,
      setTotalCount: value => { total = value; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listProjectMembers: () => (++memberCalls === 1 ? pendingMembers.promise : Promise.resolve([])),
      listIssues: async input => {
        inputs.push(input);
        return page([makeTicket(1, "Ticket")]);
      },
    });

    await service.loadTickets();
    service.invalidate(true);
    pendingMembers.resolve([{ id: 99, name: "Stale User" }]);
    await Promise.resolve();
    await Promise.resolve();

    assert.strictEqual(store.getState().ticketFilterOptions.assignees.some(a => a.id === 99), false);
    await service.searchTickets("Stale");
    assert.ok(inputs.every(input => !input.assigneeFilter || !("ids" in input.assigneeFilter) || !input.assigneeFilter.ids.includes(99)));
  });

  test("mine クイックフィルター有効かつ currentUserId 未確定時は別担当者名検索で assigned_to_id=me を上書きしない", async () => {
    const store = new DashboardStateStore();
    store.update({
      currentUserId: undefined,
      quickFilterCapabilities: { mine: "loading", open: "available" },
    });
    let tickets: Ticket[] = [];
    let total = 0;
    const inputs: IssuesListInput[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets,
      setTickets: value => { tickets = value; },
      getTotalCount: () => total,
      setTotalCount: value => { total = value; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listProjectMembers: async () => [{ id: 99, name: "Other User" }],
      listIssues: async input => {
        inputs.push(input);
        return page([]);
      },
    });

    service.setQuickFilters(["mine"]);
    await service.searchTickets("Other");
    assert.ok(inputs.length >= 2);
    assert.ok(inputs.every(input => input.assigneeFilter && "mode" in input.assigneeFilter && input.assigneeFilter.mode === "me"));
  });

  test("quickFilterCapabilities が unavailable の場合は保存済み mine / open をサーバークエリへ送らない", async () => {
    const store = new DashboardStateStore();
    store.update({
      quickFilterCapabilities: { mine: "unavailable", open: "unavailable" },
    });
    let tickets: Ticket[] = [];
    let total = 0;
    const inputs: IssuesListInput[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets,
      setTickets: value => { tickets = value; },
      getTotalCount: () => total,
      setTotalCount: value => { total = value; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async input => {
        inputs.push(input);
        return page([makeTicket(1, "Ticket")]);
      },
    });

    await service.setQuickFiltersAndReload(["mine", "open"]);
    assert.strictEqual(inputs[0].statusFilter, undefined);
    assert.strictEqual(inputs[0].assigneeFilter, undefined);

    store.update({ quickFilterCapabilities: { mine: "available", open: "available" } });
    assert.strictEqual(service.requiresMetadataReload(), true);
  });

  test("詳細フィルター statusIds と open 併用時は未完了ステータスのみサーバーへ送る", async () => {
    const store = new DashboardStateStore();
    store.update({
      quickFilterCapabilities: { mine: "available", open: "available" },
      metadataOptions: {
        trackers: [],
        priorities: [],
        statuses: [{ id: 1, name: "Open", isClosed: false }, { id: 5, name: "Closed", isClosed: true }],
      },
    });
    const settings = structuredClone(DEFAULT_TICKET_LIST_SETTINGS);
    settings.filters.statusIds = [1, 5];
    let tickets: Ticket[] = [];
    let total = 0;
    const inputs: IssuesListInput[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets,
      setTickets: value => { tickets = value; },
      getTotalCount: () => total,
      setTotalCount: value => { total = value; },
      getSettings: () => settings,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async input => {
        inputs.push(input);
        return page([]);
      },
    });

    await service.setQuickFiltersAndReload(["open"]);
    assert.deepStrictEqual(inputs[0].statusFilter, { ids: [1] });
  });

  test("ローカル編集 overlay で詳細フィルター条件に一致したチケットを pushTickets で表示する", async () => {
    const scope = getCurrentConnectionScope();
    const store = new DashboardStateStore();
    store.update({
      metadataOptions: {
        trackers: [{ id: 1, name: "Bug" }],
        priorities: [{ id: 2, name: "Normal" }],
        statuses: [{ id: 1, name: "Open", isClosed: false }, { id: 5, name: "Closed", isClosed: true }],
      },
    });
    const settings = structuredClone(DEFAULT_TICKET_LIST_SETTINGS);
    settings.filters.statusIds = [1];
    let tickets: Ticket[] = [];
    let total = 0;
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets,
      setTickets: value => { tickets = value; },
      getTotalCount: () => total,
      setTotalCount: value => { total = value; },
      getSettings: () => settings,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async input => {
        if (input.issueIds?.includes(50)) {
          return page([{ ...makeTicket(50, "Reopened locally"), statusId: 5, statusName: "Closed" }]);
        }
        return page([]);
      },
    });

    try {
      initializeTicketDraft(50, "Reopened locally", "Body", { tracker: "Bug", priority: "Normal", status: "Closed", due_date: "" }, undefined, scope);
      setTicketDraftContent(50, { subject: "Reopened locally", description: "Body", metadata: { tracker: "Bug", priority: "Normal", status: "Open", due_date: "" } }, scope);
      markDraftStatus(50, "Dirty", scope);

      await service.loadTickets();
      assert.deepStrictEqual(store.getState().tickets.map(ticket => ticket.id), [50]);
      assert.strictEqual(store.getState().tickets[0].statusId, 1);
      assert.strictEqual(store.getState().tickets[0].statusName, "Open");
    } finally {
      clearTicketDraft(50, scope);
    }
  });

  test("未訪問プロジェクトへ検索語を維持して移動した初回はメンバー取得後に担当者名検索を発行する", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [];
    let total = 0;
    let projectId = 1;
    const inputs: IssuesListInput[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: projectId, name: `Project ${projectId}` }),
      getTickets: () => tickets,
      setTickets: value => { tickets = value; },
      getTotalCount: () => total,
      setTotalCount: value => { total = value; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listProjectMembers: async (id) => id === 2 ? [{ id: 88, name: "Hanako" }] : [],
      listIssues: async input => {
        inputs.push(input);
        if (input.assigneeFilter && "ids" in input.assigneeFilter && input.assigneeFilter.ids.includes(88)) {
          return page([{ ...makeTicket(201, "Assigned"), projectId: 2, assigneeId: 88, assigneeName: "Hanako" }]);
        }
        return page([]);
      },
    });

    await service.searchTickets("Hanako");
    projectId = 2;
    service.prepareSearch();
    await service.loadTickets();
    assert.ok(inputs.some(input => input.projectId === 2 && input.assigneeFilter && "ids" in input.assigneeFilter && input.assigneeFilter.ids.includes(88)));
    assert.deepStrictEqual(store.getState().tickets.map(ticket => ticket.id), [201]);
  });

  test("検索結果の loadMoreTickets で件数変動を検出しても読み込み幅を維持して再同期する", async () => {
    const store = new DashboardStateStore();
    let tickets: Ticket[] = [];
    let total = 0;
    const inputs: IssuesListInput[] = [];
    const service = new DashboardTicketService({
      context: makeContext(store),
      getResolvedProject: () => ({ id: 1, name: "Project" }),
      getTickets: () => tickets,
      setTickets: value => { tickets = value; },
      getTotalCount: () => total,
      setTotalCount: value => { total = value; },
      getSettings: () => DEFAULT_TICKET_LIST_SETTINGS,
      loadComments: async () => undefined,
      refreshUnsynced: () => undefined,
      listIssues: async input => {
        inputs.push(input);
        if (input.descriptionQuery) { return page([], 0, input.offset); }
        if (input.offset === 0 && input.limit === 50) {
          return { tickets: Array.from({ length: 50 }, (_, idx) => makeTicket(200 - idx, `Hit ${idx}`)), totalCount: 120, offset: 0, limit: 50 };
        }
        if (input.offset === 50) {
          return { tickets: Array.from({ length: 50 }, (_, idx) => makeTicket(150 - idx, `Hit ${idx + 50}`)), totalCount: 120, offset: 50, limit: 50 };
        }
        if (input.offset === 100) {
          return { tickets: [makeTicket(100, "Hit 100")], totalCount: 121, offset: 100, limit: 50 };
        }
        return { tickets: Array.from({ length: input.limit }, (_, idx) => makeTicket(201 - idx, `Reload ${idx}`)), totalCount: 121, offset: 0, limit: input.limit };
      },
    });

    await service.searchTickets("Hit");
    await service.loadMoreTickets();
    assert.strictEqual(tickets.length, 100);
    await service.loadMoreTickets();
    const reloadCall = [...inputs].reverse().find(input => input.subjectQuery === "Hit" && input.offset === 0);
    assert.ok(reloadCall && reloadCall.limit >= 101);
    assert.ok(tickets.length >= 101);
  });
});
