import type {
  DashboardMetadataOption,
  DashboardQuickFilter,
  DashboardState,
  DashboardStatusMetadata,
} from "../dashboardProtocol";
import type { IssueAssigneeFilter, IssueStatusFilter, IssuesListInput } from "../../redmine/issues";
import type { Ticket } from "../../redmine/types";
import type { TicketFilterSelection } from "../../views/projectListSettings";
import { getPendingTicketDraftIds } from "../../views/ticketDraftStore";
import { getOfflineSyncQueue } from "../../views/offlineSyncStore";

export interface ServerIssueFilterParams {
  statusFilter: IssueStatusFilter;
  priorityIds?: number[];
  trackerIds?: number[];
  assigneeFilter?: IssueAssigneeFilter;
  dueDateBefore?: string;
  impossibleFilter: boolean;
}

const pad2 = (value: number): string => String(value).padStart(2, "0");

export const formatLocalDateOnly = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

export const previousLocalDateString = (now: Date = new Date()): string => {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return formatLocalDateOnly(yesterday);
};

export const isHighPriorityName = (priorityName: string | undefined): boolean => {
  const normalized = String(priorityName ?? "").trim().toLowerCase();
  return (
    normalized === "high" ||
    normalized === "urgent" ||
    normalized === "immediate" ||
    normalized.includes("高め") ||
    normalized.includes("急いで") ||
    normalized.includes("今すぐ") ||
    normalized.includes("緊急") ||
    normalized.includes("高")
  );
};

export const buildServerIssueFilters = (input: {
  settingsFilters: TicketFilterSelection;
  quickFilters: ReadonlySet<DashboardQuickFilter>;
  priorities: readonly DashboardMetadataOption[];
  statuses?: readonly DashboardStatusMetadata[];
  quickFilterCapabilities?: DashboardState["quickFilterCapabilities"];
  currentUserId?: number;
  now?: Date;
}): ServerIssueFilterParams => {
  const {
    settingsFilters,
    quickFilters,
    priorities,
    statuses,
    quickFilterCapabilities,
    currentUserId,
    now,
  } = input;
  let impossibleFilter = false;
  const effectiveMine = quickFilters.has("mine") && quickFilterCapabilities?.mine !== "unavailable";
  const effectiveOpen = quickFilters.has("open") && quickFilterCapabilities?.open !== "unavailable";
  const wantsOpenOnly = effectiveOpen || quickFilters.has("overdue");

  let statusFilter: IssueStatusFilter;
  if (settingsFilters.statusIds.length > 0) {
    if (wantsOpenOnly && statuses && statuses.some((status) => typeof status.isClosed === "boolean")) {
      const openStatusIds = new Set(
        statuses.filter((status) => status.isClosed === false).map((status) => status.id),
      );
      const intersected = settingsFilters.statusIds.filter((id) => openStatusIds.has(id));
      if (intersected.length === 0) {
        impossibleFilter = true;
        statusFilter = "open";
      } else {
        statusFilter = { ids: intersected };
      }
    } else {
      statusFilter = { ids: [...settingsFilters.statusIds] };
    }
  } else {
    statusFilter = wantsOpenOnly ? "open" : "all";
  }

  let priorityIds: number[] | undefined;
  const highFilterActive = quickFilters.has("high");
  if (highFilterActive && priorities.length > 0) {
    const highIds = priorities
      .filter((priority) => isHighPriorityName(priority.name))
      .map((priority) => priority.id);
    if (highIds.length === 0) {
      impossibleFilter = true;
    } else if (settingsFilters.priorityIds.length > 0) {
      const intersected = settingsFilters.priorityIds.filter((id) => highIds.includes(id));
      if (intersected.length === 0) {
        impossibleFilter = true;
      } else {
        priorityIds = intersected;
      }
    } else {
      priorityIds = highIds;
    }
  } else if (settingsFilters.priorityIds.length > 0) {
    priorityIds = [...settingsFilters.priorityIds];
  }

  const trackerIds = settingsFilters.trackerIds.length > 0
    ? [...settingsFilters.trackerIds]
    : undefined;

  let assigneeFilter: IssueAssigneeFilter | undefined;
  if (effectiveMine) {
    if (settingsFilters.assigneeIds.length > 0 && currentUserId !== undefined) {
      if (settingsFilters.assigneeIds.includes(currentUserId)) {
        assigneeFilter = { ids: [currentUserId], includeUnassigned: false };
      } else {
        impossibleFilter = true;
      }
    } else {
      assigneeFilter = { mode: "me" };
    }
  } else if (settingsFilters.assigneeIds.length > 0 || !settingsFilters.includeUnassigned) {
    assigneeFilter = {
      ids: [...settingsFilters.assigneeIds],
      includeUnassigned: settingsFilters.includeUnassigned,
    };
  }

  const dueDateBefore = quickFilters.has("overdue")
    ? previousLocalDateString(now)
    : undefined;

  return {
    statusFilter,
    ...(priorityIds ? { priorityIds } : {}),
    ...(trackerIds ? { trackerIds } : {}),
    ...(assigneeFilter ? { assigneeFilter } : {}),
    ...(dueDateBefore ? { dueDateBefore } : {}),
    impossibleFilter,
  };
};

export const needsLocalEditingOnly = (
  quickFilters: ReadonlySet<DashboardQuickFilter>,
  syncFilter: TicketFilterSelection["syncFilter"],
): boolean => quickFilters.has("editing") || (syncFilter !== undefined && syncFilter !== "all");

export const collectLocalSyncCandidateIds = (scope: string): number[] => {
  const ids = new Set<number>();
  for (const id of getPendingTicketDraftIds(scope)) {
    if (Number.isInteger(id) && id > 0) {
      ids.add(id);
    }
  }
  const queue = getOfflineSyncQueue(scope);
  for (const id of queue.tickets.keys()) {
    if (Number.isInteger(id) && id > 0) {
      ids.add(id);
    }
  }
  return Array.from(ids);
};

export const hasActiveServerFilter = (filters: ServerIssueFilterParams): boolean =>
  filters.statusFilter !== "all" ||
  Boolean(filters.priorityIds?.length) ||
  Boolean(filters.trackerIds?.length) ||
  filters.assigneeFilter !== undefined ||
  Boolean(filters.dueDateBefore);

export const toIssuesListFilterOptions = (
  filters: ServerIssueFilterParams,
): Partial<IssuesListInput> => ({
  ...(filters.statusFilter !== "all" ? { statusFilter: filters.statusFilter } : {}),
  ...(filters.priorityIds ? { priorityIds: filters.priorityIds } : {}),
  ...(filters.trackerIds ? { trackerIds: filters.trackerIds } : {}),
  ...(filters.assigneeFilter ? { assigneeFilter: filters.assigneeFilter } : {}),
  ...(filters.dueDateBefore ? { dueDateBefore: filters.dueDateBefore } : {}),
});

export const mergeTicketsById = (base: readonly Ticket[], additions: readonly Ticket[]): Ticket[] => {
  const seen = new Set<number>();
  const merged: Ticket[] = [];
  for (const ticket of [...base, ...additions]) {
    if (seen.has(ticket.id)) {
      continue;
    }
    seen.add(ticket.id);
    merged.push(ticket);
  }
  return merged;
};
