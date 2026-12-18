export type TicketSortField = "priority" | "status" | "tracker" | "assignee" | "dueDate" | "startDate";
export type SortDirection = "asc" | "desc";
export type DueDateWindow = "within1Day" | "within3Days" | "within7Days" | "overdue";

export interface TicketFilterSelection {
  subjectQuery: string;
  priorityIds: number[];
  statusIds: number[];
  trackerIds: number[];
  assigneeIds: number[];
  includeUnassigned: boolean;
}

export interface TicketSortPreference {
  field?: TicketSortField;
  direction: SortDirection;
}

export interface DueDateDisplayRule {
  showWithin7Days: boolean;
  showWithin3Days: boolean;
  showWithin1Day: boolean;
  showOverdue: boolean;
}

export interface TicketListSettings {
  filters: TicketFilterSelection;
  sort: TicketSortPreference;
  dueDate: DueDateDisplayRule;
}
