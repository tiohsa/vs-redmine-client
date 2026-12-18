import * as assert from "assert";
import { buildIssuesListQuery, listIssues } from "../layers/extension-host/features/redmine-api";
import type { RedmineIssueListResponse } from "../contracts/redmineTypes";

suite("Ticket list query", () => {
  test("builds query with required parameters", () => {
    const query = buildIssuesListQuery({
      projectId: 12,
      includeChildProjects: true,
      limit: 50,
      offset: 0,
      statusIds: ["1", "2"],
      assigneeIds: ["5"],
    });

    assert.deepStrictEqual(query, {
      project_id: 12,
      subproject_id: "*",
      limit: 50,
      offset: 0,
      sort: "id:desc",
      set_filter: 1,
      status_id: "1,2",
      assigned_to_id: "5",
    });
  });

  test("uses status_id=* when no statusIds are specified", () => {
    const query = buildIssuesListQuery({
      projectId: 5,
      includeChildProjects: false,
      limit: 25,
      offset: 0,
    });

    assert.deepStrictEqual(query, {
      project_id: 5,
      subproject_id: "!*",
      limit: 25,
      offset: 0,
      sort: "id:desc",
      set_filter: 1,
      status_id: "*",
    });
  });

  test("uses status_id=* when statusIds is an empty array", () => {
    const query = buildIssuesListQuery({
      projectId: 5,
      includeChildProjects: false,
      limit: 25,
      offset: 0,
      statusIds: [],
    });

    assert.deepStrictEqual(query, {
      project_id: 5,
      subproject_id: "!*",
      limit: 25,
      offset: 0,
      sort: "id:desc",
      set_filter: 1,
      status_id: "*",
    });
  });

  test("omits project filters for all-project searches", () => {
    const query = buildIssuesListQuery({
      includeChildProjects: true,
      limit: 25,
      offset: 0,
    });

    assert.deepStrictEqual(query, {
      limit: 25,
      offset: 0,
      sort: "id:desc",
      set_filter: 1,
      status_id: "*",
    });
  });

  test("builds Redmine subject filter query", () => {
    const query = buildIssuesListQuery({
      includeChildProjects: false,
      limit: 25,
      offset: 0,
      subjectQuery: "  login bug  ",
    });

    assert.deepStrictEqual(query, {
      limit: 25,
      offset: 0,
      subject: "~login bug",
      sort: "id:desc",
      set_filter: 1,
      status_id: "*",
    });
  });
});

suite("本文・番号検索のAPI条件", () => {
  test("本文フィルターとプロジェクト・終了状態・担当者条件を併用できる形式で送る", () => {
    const query = buildIssuesListQuery({ projectId: 8, includeChildProjects: false, limit: 50, offset: 50, descriptionQuery: " 日本語の文章 ", statusIds: ["2"], assigneeIds: ["7"] });
    assert.strictEqual(query.description, "~日本語の文章");
    assert.strictEqual(query.subproject_id, "!*");
    assert.strictEqual(query.status_id, "2");
    assert.strictEqual(query.assigned_to_id, "7");
    assert.strictEqual(query["f[]"], undefined, "短縮形式のフィルターを無効化するf[]を混在させない");
  });
  test("番号検索にも子プロジェクトを含む範囲と全ステータスを指定する", () => {
    const query = buildIssuesListQuery({ projectId: 8, includeChildProjects: true, limit: 50, offset: 0, issueIds: [123] });
    assert.strictEqual(query.issue_id, "123");
    assert.strictEqual(query.project_id, 8);
    assert.strictEqual(query.subproject_id, "*");
    assert.strictEqual(query.status_id, "*");
  });

  test("open クイックフィルターは短縮形式で status_id=open を送る", () => {
    const query = buildIssuesListQuery({
      projectId: 8,
      includeChildProjects: false,
      limit: 50,
      offset: 0,
      statusFilter: "open",
      assigneeFilter: { mode: "me" },
    });
    assert.strictEqual(query.status_id, "open");
    assert.strictEqual(query.assigned_to_id, "me");
    assert.strictEqual(query["f[]"], undefined);
  });

  test("複数フィルターや期日超過時は f[] / op[] / v[][] 形式で統一し短縮形式と混在させない", () => {
    const query = buildIssuesListQuery({
      projectId: 8,
      includeChildProjects: false,
      limit: 50,
      offset: 0,
      subjectQuery: "検索",
      statusFilter: { ids: [1, 2] },
      priorityIds: [3, 4],
      trackerIds: [5],
      assigneeFilter: { ids: [], includeUnassigned: false },
      dueDateBefore: "2026-12-08",
    });
    assert.deepStrictEqual(query["f[]"], [
      "subproject_id",
      "subject",
      "status_id",
      "priority_id",
      "tracker_id",
      "assigned_to_id",
      "due_date",
    ]);
    assert.strictEqual(query["op[subproject_id]"], "!*");
    assert.strictEqual(query["op[subject]"], "~");
    assert.deepStrictEqual(query["v[subject][]"], ["検索"]);
    assert.strictEqual(query["op[status_id]"], "=");
    assert.deepStrictEqual(query["v[status_id][]"], ["1", "2"]);
    assert.deepStrictEqual(query["v[priority_id][]"], ["3", "4"]);
    assert.deepStrictEqual(query["v[tracker_id][]"], ["5"]);
    assert.strictEqual(query["op[assigned_to_id]"], "*");
    assert.strictEqual(query["op[due_date]"], "<=");
    assert.deepStrictEqual(query["v[due_date][]"], ["2026-12-08"]);
    assert.strictEqual(query.status_id, undefined);
    assert.strictEqual(query.subject, undefined);
    assert.strictEqual(query.subproject_id, undefined);
  });

  test("listIssues は 100 件を超える limit を 100 件単位に分割取得して nextOffset を返す", async () => {
    const calls: Array<{ limit: unknown; offset: unknown }> = [];
    const makeRawIssue = (id: number): RedmineIssueListResponse["issues"][number] => ({
      id,
      subject: `Issue ${id}`,
      project: { id: 1, name: "Project" },
    });
    const result = await listIssues(
      { projectId: 1, includeChildProjects: false, limit: 150, offset: 0 },
      async <T>(options: { query?: Record<string, unknown> }): Promise<T> => {
        const limit = Number(options.query?.limit ?? 0);
        const offset = Number(options.query?.offset ?? 0);
        calls.push({ limit, offset });
        const count = offset === 0 ? 100 : 50;
        return {
          issues: Array.from({ length: count }, (_, idx) => makeRawIssue(200 - offset - idx)),
          total_count: 180,
          limit,
          offset,
        } as unknown as T;
      },
    );
    assert.deepStrictEqual(calls, [
      { limit: 100, offset: 0 },
      { limit: 50, offset: 100 },
    ]);
    assert.strictEqual(result.tickets.length, 150);
    assert.strictEqual(result.totalCount, 180);
    assert.strictEqual(result.nextOffset, 150);
  });

  test("listIssues はサーバーのページ上限が 100 未満でも目標件数まで分割取得する", async () => {
    const offsets: number[] = [];
    const makeRawIssue = (id: number): RedmineIssueListResponse["issues"][number] => ({
      id,
      subject: `Issue ${id}`,
      project: { id: 1, name: "Project" },
    });
    const result = await listIssues(
      { projectId: 1, includeChildProjects: false, limit: 150, offset: 0 },
      async <T>(options: { query?: Record<string, unknown> }): Promise<T> => {
        const offset = Number(options.query?.offset ?? 0);
        offsets.push(offset);
        return {
          issues: Array.from({ length: 25 }, (_, idx) => makeRawIssue(200 - offset - idx)),
          total_count: 180,
          limit: 25,
          offset,
        } as unknown as T;
      },
    );
    assert.deepStrictEqual(offsets, [0, 25, 50, 75, 100, 125]);
    assert.strictEqual(result.tickets.length, 150);
    assert.strictEqual(result.nextOffset, 150);
  });

  test("listIssues は空配列または offset 非進捗応答で無限ループせず終了する", async () => {
    let calls = 0;
    const result = await listIssues(
      { projectId: 1, includeChildProjects: false, limit: 150, offset: 0 },
      async <T>(): Promise<T> => {
        calls++;
        return {
          issues: [{ id: 1, subject: "Stuck", project: { id: 1, name: "Project" } }],
          total_count: 100,
          limit: 25,
          offset: 0,
        } as unknown as T;
      },
    );
    assert.strictEqual(calls, 2);
    assert.strictEqual(result.tickets.length, 1);
  });
});
