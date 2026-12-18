import * as vscode from "vscode";
import { requestJson, type QueryParams, type RequestOptions } from "./client";
import {
  Comment,
  RedmineIssueDetailResponse,
  RedmineIssueListResponse,
  RedmineIssueStatusResponse,
  RedminePriorityResponse,
  RedmineTrackerResponse,
  Ticket,
  TicketUpdateFields,
  UploadToken,
} from "../../../../../contracts/redmineTypes";

export type IssueStatusFilter = "all" | "open" | { ids: number[] };

export type IssueAssigneeFilter =
  | { mode: "me" }
  | { ids: number[]; includeUnassigned: boolean };

export interface IssuesListInput {
  projectId?: number;
  includeChildProjects: boolean;
  limit: number;
  offset: number;
  sort?: string;
  subjectQuery?: string;
  descriptionQuery?: string;
  issueIds?: number[];
  statusIds?: string[];
  assigneeIds?: string[];
  statusFilter?: IssueStatusFilter;
  priorityIds?: number[];
  trackerIds?: number[];
  assigneeFilter?: IssueAssigneeFilter;
  dueDateBefore?: string;
}

type IssueStatusRequester = (options: RequestOptions) => Promise<RedmineIssueStatusResponse>;
type IssueListRequester = <T>(options: RequestOptions) => Promise<T>;

const REDMINE_MAX_ISSUE_LIMIT = 100;

const needsStructuredFilters = (input: IssuesListInput): boolean => {
  if (input.priorityIds && input.priorityIds.length > 0) {
    return true;
  }
  if (input.trackerIds && input.trackerIds.length > 0) {
    return true;
  }
  if (input.dueDateBefore) {
    return true;
  }
  if (input.statusFilter && typeof input.statusFilter === "object" && input.statusFilter.ids.length > 0) {
    return true;
  }
  if (input.assigneeFilter && "includeUnassigned" in input.assigneeFilter && !input.assigneeFilter.includeUnassigned) {
    return true;
  }
  return false;
};

const buildStructuredIssuesListQuery = (input: IssuesListInput, sort: string): QueryParams => {
  const query: QueryParams = {
    limit: input.limit,
    offset: input.offset,
    sort,
    set_filter: 1,
  };
  const fields: string[] = [];

  if (input.projectId !== undefined) {
    query.project_id = input.projectId;
    fields.push("subproject_id");
    query["op[subproject_id]"] = input.includeChildProjects ? "*" : "!*";
  }

  const subjectQuery = input.subjectQuery?.trim();
  if (subjectQuery) {
    fields.push("subject");
    query["op[subject]"] = "~";
    query["v[subject][]"] = [subjectQuery];
  }

  const descriptionQuery = input.descriptionQuery?.trim();
  if (descriptionQuery) {
    fields.push("description");
    query["op[description]"] = "~";
    query["v[description][]"] = [descriptionQuery];
  }

  if (input.issueIds?.length) {
    fields.push("issue_id");
    query["op[issue_id]"] = "=";
    query["v[issue_id][]"] = [input.issueIds.join(",")];
  }

  fields.push("status_id");
  if (input.statusFilter === "open") {
    query["op[status_id]"] = "o";
  } else if (input.statusFilter && typeof input.statusFilter === "object" && input.statusFilter.ids.length > 0) {
    query["op[status_id]"] = "=";
    query["v[status_id][]"] = input.statusFilter.ids.map(String);
  } else if (input.statusIds && input.statusIds.length > 0) {
    query["op[status_id]"] = "=";
    query["v[status_id][]"] = input.statusIds;
  } else {
    query["op[status_id]"] = "*";
  }

  if (input.priorityIds && input.priorityIds.length > 0) {
    fields.push("priority_id");
    query["op[priority_id]"] = "=";
    query["v[priority_id][]"] = input.priorityIds.map(String);
  }

  if (input.trackerIds && input.trackerIds.length > 0) {
    fields.push("tracker_id");
    query["op[tracker_id]"] = "=";
    query["v[tracker_id][]"] = input.trackerIds.map(String);
  }

  if (input.assigneeFilter) {
    if ("mode" in input.assigneeFilter) {
      fields.push("assigned_to_id");
      query["op[assigned_to_id]"] = "=";
      query["v[assigned_to_id][]"] = ["me"];
    } else if (!input.assigneeFilter.includeUnassigned) {
      fields.push("assigned_to_id");
      if (input.assigneeFilter.ids.length > 0) {
        query["op[assigned_to_id]"] = "=";
        query["v[assigned_to_id][]"] = input.assigneeFilter.ids.map(String);
      } else {
        query["op[assigned_to_id]"] = "*";
      }
    }
  } else if (input.assigneeIds && input.assigneeIds.length > 0) {
    fields.push("assigned_to_id");
    query["op[assigned_to_id]"] = "=";
    query["v[assigned_to_id][]"] = input.assigneeIds;
  }

  if (input.dueDateBefore) {
    fields.push("due_date");
    query["op[due_date]"] = "<=";
    query["v[due_date][]"] = [input.dueDateBefore];
  }

  query["f[]"] = fields;
  return query;
};

export const buildIssuesListQuery = (input: IssuesListInput): QueryParams => {
  const sort = input.sort ?? "id:desc";
  if (needsStructuredFilters(input)) {
    return buildStructuredIssuesListQuery(input, sort);
  }

  const query: QueryParams = {
    limit: input.limit,
    offset: input.offset,
    sort,
    set_filter: 1,
  };

  if (input.projectId !== undefined) {
    query.project_id = input.projectId;
    query.subproject_id = input.includeChildProjects ? "*" : "!*";
  }

  const subjectQuery = input.subjectQuery?.trim();
  if (subjectQuery) {
    query.subject = `~${subjectQuery}`;
  }
  if (input.descriptionQuery?.trim()) {
    query.description = `~${input.descriptionQuery.trim()}`;
  }
  if (input.issueIds?.length) {
    query.issue_id = input.issueIds.join(",");
  }

  if (input.statusFilter === "open") {
    query.status_id = "open";
  } else {
    query.status_id = (input.statusIds && input.statusIds.length > 0)
      ? input.statusIds.join(",")
      : "*";
  }
  if (input.assigneeFilter && "mode" in input.assigneeFilter) {
    query.assigned_to_id = "me";
  } else if (input.assigneeIds && input.assigneeIds.length > 0) {
    query.assigned_to_id = input.assigneeIds.join(",");
  }

  return query;
};

export interface IssuesListResult {
  tickets: Ticket[];
  totalCount: number;
  limit: number;
  offset: number;
  nextOffset?: number;
}

const mapIssueListItem = (issue: RedmineIssueListResponse["issues"][number]): Ticket => ({
  id: issue.id,
  subject: issue.subject,
  description: issue.description,
  projectId: issue.project.id,
  projectName: issue.project.name,
  parentId: issue.parent?.id,
  statusId: issue.status?.id,
  statusName: issue.status?.name,
  priorityId: issue.priority?.id,
  priorityName: issue.priority?.name,
  trackerId: issue.tracker?.id,
  trackerName: issue.tracker?.name,
  assigneeId: issue.assigned_to?.id,
  assigneeName: issue.assigned_to?.name,
  createdAt: issue.created_on,
  updatedAt: issue.updated_on,
  startDate: issue.start_date,
  dueDate: issue.due_date,
  doneRatio: issue.done_ratio,
  estimatedHours: issue.estimated_hours ?? undefined,
  authorName: issue.author?.name,
});

export const listIssues = async (
  input: IssuesListInput,
  requester: IssueListRequester = requestJson,
): Promise<IssuesListResult> => {
  const requestedLimit = Math.max(1, Math.floor(input.limit));
  const collected: Ticket[] = [];
  const seenIds = new Set<number>();
  let currentOffset = input.offset;
  let totalCount = 0;

  while (collected.length < requestedLimit) {
    const previousOffset = currentOffset;
    const batchLimit = Math.min(REDMINE_MAX_ISSUE_LIMIT, requestedLimit - collected.length);
    const response = await requester<RedmineIssueListResponse>({
      method: "GET",
      path: "/issues.json",
      query: buildIssuesListQuery({ ...input, limit: batchLimit, offset: currentOffset }),
    });
    const batchTickets = response.issues.map(mapIssueListItem);
    for (const ticket of batchTickets) {
      if (seenIds.has(ticket.id)) {
        continue;
      }
      seenIds.add(ticket.id);
      collected.push(ticket);
    }
    const responseOffset = response.offset ?? currentOffset;
    const nextOffset = responseOffset + response.issues.length;
    currentOffset = nextOffset;
    totalCount = response.total_count ?? Math.max(totalCount, currentOffset);
    if (response.issues.length === 0 || nextOffset <= previousOffset || currentOffset >= totalCount) {
      break;
    }
  }

  return {
    tickets: collected,
    totalCount,
    limit: requestedLimit,
    offset: input.offset,
    nextOffset: currentOffset,
  };
};

export interface IssueDetailResult {
  ticket: Ticket;
  comments: Comment[];
  childIssueIds?: number[];
}

export type IssueUploadInput = UploadToken;

export interface IssueCreateInput {
  projectId: number;
  subject: string;
  description: string;
  uploads?: IssueUploadInput[];
  statusId?: number;
  trackerId?: number;
  priorityId?: number;
  dueDate?: string;
  parentId?: number;
  startDate?: string;
  doneRatio?: number;
  estimatedHours?: number;
  assigneeId?: number;
}

export const buildIssueCreatePayload = (input: IssueCreateInput): Record<string, unknown> => ({
  issue: {
    project_id: input.projectId,
    subject: input.subject,
    description: input.description,
    uploads: input.uploads ?? [],
    ...(input.statusId !== undefined ? { status_id: input.statusId } : {}),
    ...(input.trackerId !== undefined ? { tracker_id: input.trackerId } : {}),
    ...(input.priorityId !== undefined ? { priority_id: input.priorityId } : {}),
    ...(input.dueDate !== undefined ? { due_date: input.dueDate } : {}),
    ...(input.parentId !== undefined ? { parent_issue_id: input.parentId } : {}),
    ...(input.startDate !== undefined ? { start_date: input.startDate } : {}),
    ...(input.doneRatio !== undefined ? { done_ratio: input.doneRatio } : {}),
    ...(input.estimatedHours !== undefined ? { estimated_hours: input.estimatedHours } : {}),
    ...(input.assigneeId !== undefined ? { assigned_to_id: input.assigneeId } : {}),
  },
});

export const createIssue = async (input: IssueCreateInput): Promise<number | undefined> => {
  const response = await requestJson<{ issue?: { id?: number } }>({
    method: "POST",
    path: "/issues.json",
    body: buildIssueCreatePayload(input),
  });
  return response.issue?.id;
};

export const deleteIssue = async (issueId: number): Promise<void> => {
  await requestJson({
    method: "DELETE",
    path: `/issues/${issueId}.json`,
  });
};

export interface IssueUpdateInput {
  issueId: number;
  fields: TicketUpdateFields;
}

export const buildIssueUpdatePayload = (
  fields: TicketUpdateFields,
): Record<string, unknown> => {
  const payload: Record<string, unknown> = {};
  if (fields.subject !== undefined) {
    payload.subject = fields.subject;
  }
  if (fields.description !== undefined) {
    payload.description = fields.description;
  }
  if (fields.projectId !== undefined) {
    payload.project_id = fields.projectId;
  }
  if (fields.statusId !== undefined) {
    payload.status_id = fields.statusId;
  }
  if (fields.assignedToId !== undefined) {
    // TicketUpdateHandler は編集時の metadata 解決結果を assignedToId に保持する。
    // create 系で使う assigneeId も後方互換のため受け付けるが、編集値を優先する。
    payload.assigned_to_id = fields.assignedToId;
  } else if (fields.assigneeId !== undefined) {
    // Redmine では 0 を送ると "not found" エラーになるため、クリア時は空文字を送る
    payload.assigned_to_id = fields.assigneeId === 0 ? "" : fields.assigneeId;
  }
  if (fields.trackerId !== undefined) {
    payload.tracker_id = fields.trackerId;
  }
  if (fields.priorityId !== undefined) {
    payload.priority_id = fields.priorityId;
  }
  if (fields.dueDate !== undefined) {
    payload.due_date = fields.dueDate;
  }
  if (fields.startDate !== undefined) {
    payload.start_date = fields.startDate;
  }
  if (fields.doneRatio !== undefined) {
    payload.done_ratio = fields.doneRatio;
  }
  if (fields.estimatedHours !== undefined) {
    payload.estimated_hours = fields.estimatedHours;
  }
  if (fields.uploads !== undefined) {
    payload.uploads = fields.uploads;
  }
  // author removed

  return { issue: payload };
};

export const updateIssue = async (input: IssueUpdateInput): Promise<void> => {
  await requestJson({
    method: "PUT",
    path: `/issues/${input.issueId}.json`,
    body: buildIssueUpdatePayload(input.fields),
  });
};

export const getIssueDetail = async (issueId: number, includeChildren = false): Promise<IssueDetailResult> => {
  const response = await requestJson<RedmineIssueDetailResponse>({
    method: "GET",
    path: `/issues/${issueId}.json`,
    query: { include: includeChildren ? "journals,children" : "journals" },
  });

  const issue = response.issue;
  const ticket: Ticket = {
    id: issue.id,
    subject: issue.subject,
    description: issue.description,
    projectId: issue.project.id,
    projectName: issue.project.name,
    parentId: issue.parent?.id,
    statusId: issue.status?.id,
    statusName: issue.status?.name,
    priorityId: issue.priority?.id,
    priorityName: issue.priority?.name,
    trackerId: issue.tracker?.id,
    trackerName: issue.tracker?.name,
    assigneeId: issue.assigned_to?.id,
    assigneeName: issue.assigned_to?.name,
    createdAt: issue.created_on,
    updatedAt: issue.updated_on,
    dueDate: issue.due_date,
    startDate: issue.start_date,
    doneRatio: issue.done_ratio,
    estimatedHours: issue.estimated_hours ?? undefined,
    // authorId removed
  };

  const comments: Comment[] = (issue.journals ?? [])
    .filter((journal) => (journal.notes ?? "").trim().length > 0)
    .map((journal) => ({
      id: journal.id,
      ticketId: issue.id,
      authorId: journal.user?.id ?? 0,
      authorName: journal.user?.name ?? "Unknown",
      body: journal.notes ?? "",
      createdAt: journal.created_on,
      updatedAt: journal.updated_on,
      editableByCurrentUser: false,
    }));

  if (!includeChildren || issue.children === undefined) { return { ticket, comments }; }
  const childIssueIds: number[] = [];
  const descendants = [...issue.children];
  while (descendants.length > 0) {
    const child = descendants.pop();
    if (!child) { throw new Error(vscode.l10n.t("Redmine returned an invalid ticket hierarchy.")); }
    childIssueIds.push(child.id);
    for (const nestedChild of child.children ?? []) { descendants.push(nestedChild); }
  }
  return { ticket, comments, childIssueIds };
};

export const listIssueStatuses = async (
  requester: IssueStatusRequester = requestJson,
): Promise<Array<{ id: number; name: string; isClosed?: boolean }>> => {
  const response = await requester({
    method: "GET",
    path: "/issue_statuses.json",
  });

  return (response.issue_statuses ?? []).map((status) => ({
    id: status.id,
    name: status.name,
    ...(typeof status.is_closed === "boolean" ? { isClosed: status.is_closed } : {}),
  }));
};

export const listTrackers = async (): Promise<Array<{ id: number; name: string }>> => {
  const response = await requestJson<RedmineTrackerResponse>({
    method: "GET",
    path: "/trackers.json",
  });

  return response.trackers ?? [];
};

export const getIssueAllowedStatuses = async (issueId: number): Promise<Array<{ id: number; name: string }>> => {
  const response = await requestJson<RedmineIssueDetailResponse>({
    method: "GET",
    path: `/issues/${issueId}.json`,
    query: { include: "allowed_statuses" },
  });
  return response.issue.allowed_statuses ?? [];
};

export const listIssuePriorities = async (): Promise<Array<{ id: number; name: string }>> => {
  const response = await requestJson<RedminePriorityResponse>({
    method: "GET",
    path: "/enumerations/issue_priorities.json",
  });

  return response.issue_priorities ?? [];
};
