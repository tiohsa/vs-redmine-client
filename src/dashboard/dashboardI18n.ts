import * as vscode from "vscode";

export interface DashboardStrings {
  language: string;
  projectSearchResults: string;
  projectSelectedOutsideSearch: string;
  detailFocus: string;
  discardUnavailableReason: string;
  syncUnavailableReason: string;

  dashboardTitle: string;
  selectTicketHint: string;
  searchEmptyHint: string;
  retry: string;
  startDate: string;
  dueDateLabel: string;
  descriptionLabel: string;
  selectOption: string;
  parentLabel: string;
  projectLabel: string;
  synced: string;
  draft: string;
  composerHint: string;
  // Header
  selectProjectPlaceholder: string;
  selectProjectTitle: string;
  projectSearchPlaceholder: string;
  clearProjectSearch: string;
  noMatchingProjects: string;
  includeChildren: string;
  includeChildrenOn: string;
  includeChildrenOff: string;
  toggleDensity: string;
  refresh: string;
  refreshing: string;
  newTicket: string;
  // Tabs
  tabTickets: string;
  tabUnsynced: string;
  tabEditing: string;
  tabComments: string;
  tabSettings: string;
  // Editing tab
  editingCountLabel: string;
  editingFilterLabel: string;
  editingFilterAll: string;
  editingFilterTicket: string;
  editingFilterNewTicket: string;
  editingFilterComment: string;
  editingKindTicket: string;
  editingKindNewTicket: string;
  editingKindComment: string;
  noEditingItems: string;
  noMatchingEditingItems: string;
  // Search
  searchPlaceholder: string;
  clearSearch: string;
  layoutModeLabel: string;
  layoutAuto: string;
  layoutSingle: string;
  layoutSplit: string;
  quickFiltersLabel: string;
  quickMyIssues: string;
  quickOpen: string;
  quickOverdue: string;
  quickHighPriority: string;
  quickUnsynced: string;
  clearFilters: string;
  openSettingsJson: string;
  unsyncedShort: string;
  quickMyIssuesUnavailable: string;
  quickOpenUnavailable: string;
  quickFilterCapabilityLoading: string;
  quickMyIssuesUnavailableSelected: string;
  quickOpenUnavailableSelected: string;
  advancedFilters: string;
  closeFilters: string;
  applyFilters: string;
  resetFilters: string;
  overview: string;
  shownLoadedTotal: string;
  loadedTickets: string;
  shownLoadedTickets: string;
  // Sync states
  syncDirty: string;
  syncEditing: string;
  syncQueued: string;
  syncRecoveryPending: string;
  syncOutcomeUnknown: string;
  syncConflict: string;
  syncFailed: string;
  syncSyncing: string;
  syncReviewRequired: string;
  // Due date badges
  dueOverdue: string;
  due1Day: string;
  due3Days: string;
  due7Days: string;
  // Ticket row
  expandTitle: string;
  collapseTitle: string;
  ticketActionMenu: string;
  openInEditor: string;
  addCommentAction: string;
  openInBrowser: string;
  deleteAction: string;
  createChildTicket: string;
  // Ticket list states
  noProjectSelected: string;
  loadingTickets: string;
  errorLabel: string;
  noTicketsFound: string;
  loadMore: string;
  loadingMore: string;
  ticketCountLabel: string;
  // Ticket detail panel
  openTicketTooltip: string;
  syncToRedmine: string;
  retrySync: string;
  resolveRecovery: string;
  resolveRecoveryTooltip: string;
  syncTicketTooltip: string;
  remoteDescription: string;
  descriptionUnsyncedWarning: string;
  noDescription: string;
  dismissDetail: string;
  ticketMetadata: string;
  editMetadata: string;
  applyMetadata: string;
  applyingMetadata: string;
  metadataApplyHint: string;
  notSet: string;
  closeDetail: string;
  openDetail: string;
  resizeCommentPanel: string;
  statusFallbackHint: string;
  loadingEditOptions: string;
  trackerUnavailable: string;
  // Composer panel
  createChildTicketTitle: string;
  createNewTicketTitle: string;
  loadingTrackers: string;
  cancelAction: string;
  createDraft: string;
  assigneeUnassigned: string;
  // Filter chips
  filterSubjectPrefix: string;
  filterAssigneeCount: string;
  filterIncludeUnassigned: string;
  filterStatusCount: string;
  // Unsynced tab
  unsyncedKindTicket: string;
  unsyncedKindNewTicket: string;
  unsyncedKindComment: string;
  unsyncedKindFile: string;
  discardAction: string;
  discardPendingDraft: string;
  discardLaterChangesAction: string;
  discardTitle: string;
  discardLaterChangesTitle: string;
  moreActions: string;
  abandonAction: string;
  showAbandoned: string;
  hideAbandoned: string;
  abandonedCount: string;
  startNewTicketEdit: string;
  deleteRetainedRecord: string;
  deleteAllAbandonedRecords: string;
  processingRecord: string;
  syncAbandoned: string;
  syncAllBtn: string;
  unsyncedCountLabel: string;
  localPendingChanges: string;
  openPendingPreview: string;
  selectAllUnsynced: string;
  selectUnsyncedItem: string;
  selectedCount: string;
  syncSelectedBtn: string;
  discardSelectedBtn: string;
  selectionUnavailableReason: string;
  // Comments tab
  commentsForTicket: string;
  reloadComments: string;
  noTicketSelected: string;
  loadingComments: string;
  noComments: string;
  unsyncedEditBadge: string;
  unsyncedEditAriaLabel: string;
  // Settings tab — API key
  sectionApiKey: string;
  apiKeyStatusSet: string;
  apiKeyStatusNotSet: string;
  setApiKeyBtn: string;
  changeApiKeyBtn: string;
  clearApiKeyBtn: string;
  // Settings tab
  sectionConnection: string;
  redmineUrlLabel: string;
  defaultProjectLabel: string;
  requestTimeoutLabel: string;
  ignoreSSLErrorsLabel: string;
  ignoreSSLErrorsWarning: string;
  sectionTickets: string;
  includeChildProjectsLabel: string;
  sectionEditor: string;
  editorStorageDirectoryLabel: string;
  defaultSubjectLabel: string;
  defaultDescriptionLabel: string;
  defaultTrackerLabel: string;
  defaultPriorityLabel: string;
  defaultStatusLabel: string;
  defaultStartDateLabel: string;
  defaultDueDateLabel: string;
  resetEditorDefaults: string;
  sectionTicketFilter: string;
  filterAssigneeLabel: string;
  filterAssigneeAria: string;
  filterIncludeUnassignedLabel: string;
  filterStatusLabel: string;
  filterStatusAria: string;
  sectionSort: string;
  sortFieldLabel: string;
  sortDefaultOption: string;
  sortPriority: string;
  sortStatus: string;
  sortTracker: string;
  sortAssignee: string;
  sortDirectionLabel: string;
  sortAsc: string;
  sortDesc: string;
  sectionDueDate: string;
  sectionSync: string;
  offlineSyncModeLabel: string;
  offlineSyncAuto: string;
  offlineSyncManual: string;
  sectionDisplay: string;
  showStatusLabel: string;
  showDueDateLabel: string;
  showTrackerLabel: string;
  showPriorityLabel: string;
  showAssigneeLabel: string;
  followActiveEditorLabel: string;
  sectionGeneral: string;
  ticketLimitLabel: string;
  resetSettings: string;
  sectionMaintenance: string;
  dashboardCacheHeading: string;
  dashboardCacheDescription: string;
  resetDashboardCache: string;
  dashboardViewStateHeading: string;
  dashboardViewStateDescription: string;
  resetViewState: string;
  maintenanceSafetyNote: string;
  viewStateReset: string;
  // Project label
  projectNone: string;
}

export const buildDashboardStrings = (): DashboardStrings => ({
  language: vscode.env.language,
  dashboardTitle: vscode.l10n.t("Dashboard"),
  selectTicketHint: vscode.l10n.t("Select a ticket to view its details and actions."),
  searchEmptyHint: vscode.l10n.t("Try another search or review your ticket filters in Settings."),
  retry: vscode.l10n.t("Retry"),
  startDate: vscode.l10n.t("Start date"),
  dueDateLabel: vscode.l10n.t("Due date"),
  descriptionLabel: vscode.l10n.t("Description"),
  selectOption: vscode.l10n.t("Select…"),
  parentLabel: vscode.l10n.t("Parent"),
  projectLabel: vscode.l10n.t("Project"),
  synced: vscode.l10n.t("Synced"),
  draft: vscode.l10n.t("Draft"),
  composerHint: vscode.l10n.t("Create a draft, edit it in the editor, then sync the ticket."),
  // Header
  projectSearchResults: vscode.l10n.t("Search results"),
  projectSelectedOutsideSearch: vscode.l10n.t("Current selection (outside search results)"),
  detailFocus: vscode.l10n.t("Expand detail area"),
  discardUnavailableReason: vscode.l10n.t("Discard is unavailable for this synchronization state. Review the saved state before continuing."),
  syncUnavailableReason: vscode.l10n.t("Synchronization is unavailable for this item. Review its synchronization state."),
  selectProjectPlaceholder: vscode.l10n.t("All projects"),
  selectProjectTitle: vscode.l10n.t("Select project"),
  projectSearchPlaceholder: vscode.l10n.t("Search projects…"),
  clearProjectSearch: vscode.l10n.t("Clear project search"),
  noMatchingProjects: vscode.l10n.t("No matching projects"),
  includeChildren: vscode.l10n.t("Include children"),
  includeChildrenOn: vscode.l10n.t("Include child projects: ON"),
  includeChildrenOff: vscode.l10n.t("Include child projects: OFF"),
  toggleDensity: vscode.l10n.t("Toggle density (Standard / Compact)"),
  refresh: vscode.l10n.t("Refresh dashboard"),
  refreshing: vscode.l10n.t("Refreshing…"),
  newTicket: vscode.l10n.t("New ticket"),
  // Tabs
  tabTickets: vscode.l10n.t("Tickets"),
  tabUnsynced: vscode.l10n.t("Unsynced"),
  tabEditing: vscode.l10n.t("Editing"),
  tabComments: vscode.l10n.t("Comments"),
  tabSettings: vscode.l10n.t("Settings"),
  // Editing tab
  editingCountLabel: vscode.l10n.t("Editing: {0}"),
  editingFilterLabel: vscode.l10n.t("Filter editing items"),
  editingFilterAll: vscode.l10n.t("All"),
  editingFilterTicket: vscode.l10n.t("Existing tickets"),
  editingFilterNewTicket: vscode.l10n.t("New drafts"),
  editingFilterComment: vscode.l10n.t("Comments"),
  editingKindTicket: vscode.l10n.t("Ticket"),
  editingKindNewTicket: vscode.l10n.t("New draft"),
  editingKindComment: vscode.l10n.t("Comment"),
  noEditingItems: vscode.l10n.t("No items currently being edited."),
  noMatchingEditingItems: vscode.l10n.t("No editing items match this filter."),
  // Search
  searchPlaceholder: vscode.l10n.t("Ticket number, subject or description…"),
  clearSearch: vscode.l10n.t("Clear search"),
  layoutModeLabel: vscode.l10n.t("Ticket layout"),
  layoutAuto: vscode.l10n.t("Automatic layout"),
  layoutSingle: vscode.l10n.t("One column"),
  layoutSplit: vscode.l10n.t("Two columns"),
  quickFiltersLabel: vscode.l10n.t("Quick filters"),
  quickMyIssues: vscode.l10n.t("My Issues"),
  quickOpen: vscode.l10n.t("Open issues"),
  quickOverdue: vscode.l10n.t("Overdue"),
  quickHighPriority: vscode.l10n.t("High priority"),
  quickUnsynced: vscode.l10n.t("Unsynced"),
  clearFilters: vscode.l10n.t("Clear filters"),
  openSettingsJson: vscode.l10n.t("Open settings.json"),
  unsyncedShort: vscode.l10n.t("Unsynced"),
  quickMyIssuesUnavailable: vscode.l10n.t("Current Redmine user is unavailable"),
  quickOpenUnavailable: vscode.l10n.t("Issue status metadata is unavailable"),
  quickFilterCapabilityLoading: vscode.l10n.t("Filter capability is loading; the saved preference is not currently applied."),
  quickMyIssuesUnavailableSelected: vscode.l10n.t("Current Redmine user is unavailable; the saved My Issues preference is not applied."),
  quickOpenUnavailableSelected: vscode.l10n.t("Issue status metadata is unavailable; the saved Open preference is not applied."),
  advancedFilters: vscode.l10n.t("Filters…"),
  closeFilters: vscode.l10n.t("Close filters"),
  applyFilters: vscode.l10n.t("Apply filters"),
  resetFilters: vscode.l10n.t("Reset ticket filters"),
  overview: vscode.l10n.t("Overview"),
  loadedTickets: vscode.l10n.t("{0} tickets loaded"),
  shownLoadedTickets: vscode.l10n.t("{0} shown / {1} tickets loaded"),
  shownLoadedTotal: vscode.l10n.t("{0} shown · {1} loaded · {2} total"),
  // Sync states
  syncDirty: vscode.l10n.t("Unsynced changes"),
  syncEditing: vscode.l10n.t("Editing"),
  syncQueued: vscode.l10n.t("Waiting to sync"),
  syncRecoveryPending: vscode.l10n.t("Recovery pending"),
  syncOutcomeUnknown: vscode.l10n.t("Remote outcome unknown"),
  syncConflict: vscode.l10n.t("Conflicting changes"),
  syncFailed: vscode.l10n.t("Sync failed"),
  syncSyncing: vscode.l10n.t("Syncing…"),
  syncReviewRequired: vscode.l10n.t("Review required"),
  // Due date badges
  dueOverdue: vscode.l10n.t("Overdue"),
  due1Day: vscode.l10n.t("Within 1 day"),
  due3Days: vscode.l10n.t("Within 3 days"),
  due7Days: vscode.l10n.t("Within 7 days"),
  // Ticket row
  expandTitle: vscode.l10n.t("Expand"),
  collapseTitle: vscode.l10n.t("Collapse"),
  ticketActionMenu: vscode.l10n.t("Ticket actions"),
  openInEditor: vscode.l10n.t("Edit in VS Code"),
  addCommentAction: vscode.l10n.t("Add comment"),
  openInBrowser: vscode.l10n.t("Open in browser"),
  deleteAction: vscode.l10n.t("Delete"),
  createChildTicket: vscode.l10n.t("Create child ticket"),
  // Ticket list states
  noProjectSelected: vscode.l10n.t("Enter a ticket number or text to search all projects."),
  loadingTickets: vscode.l10n.t("Loading tickets…"),
  errorLabel: vscode.l10n.t("Error"),
  noTicketsFound: vscode.l10n.t("No tickets match the filter."),
  loadMore: vscode.l10n.t("Load more…"),
  loadingMore: vscode.l10n.t("Loading more tickets…"),
  ticketCountLabel: vscode.l10n.t("Showing {0} tickets"),
  // Ticket detail panel
  openTicketTooltip: vscode.l10n.t("Edit ticket Markdown in VS Code"),
  syncToRedmine: vscode.l10n.t("Sync to Redmine"),
  retrySync: vscode.l10n.t("Retry sync"),
  resolveRecovery: vscode.l10n.t("Review recovery"),
  resolveRecoveryTooltip: vscode.l10n.t("Review available recovery actions before continuing."),
  syncTicketTooltip: vscode.l10n.t("Sync VS Code editor changes to Redmine"),
  remoteDescription: vscode.l10n.t("Description (on Redmine)"),
  descriptionUnsyncedWarning: vscode.l10n.t("Changes may not yet be reflected in the Redmine description below."),
  noDescription: vscode.l10n.t("No description."),
  dismissDetail: vscode.l10n.t("Dismiss ticket detail"),
  ticketMetadata: vscode.l10n.t("Ticket information"),
  editMetadata: vscode.l10n.t("Edit"),
  applyMetadata: vscode.l10n.t("Apply changes"),
  applyingMetadata: vscode.l10n.t("Applying…"),
  metadataApplyHint: vscode.l10n.t("Apply changes to the local editor or draft, then sync to Redmine."),
  notSet: vscode.l10n.t("Not set"),
  closeDetail: vscode.l10n.t("Close detail"),
  openDetail: vscode.l10n.t("Open detail"),
  resizeCommentPanel: vscode.l10n.t("Resize comment panel height"),
  statusFallbackHint: vscode.l10n.t("Status options using global fallback."),
  loadingEditOptions: vscode.l10n.t("Loading edit options…"),
  trackerUnavailable: vscode.l10n.t("Cannot edit: tracker options unavailable."),
  // Composer panel
  createChildTicketTitle: vscode.l10n.t("Create child ticket"),
  createNewTicketTitle: vscode.l10n.t("Create new ticket"),
  loadingTrackers: vscode.l10n.t("Loading trackers…"),
  cancelAction: vscode.l10n.t("Cancel"),
  createDraft: vscode.l10n.t("Create Markdown draft"),
  assigneeUnassigned: vscode.l10n.t("Unassigned"),
  // Filter chips
  filterSubjectPrefix: vscode.l10n.t("Subject: "),
  filterAssigneeCount: vscode.l10n.t("Assignee"),
  filterIncludeUnassigned: vscode.l10n.t("Include unassigned"),
  filterStatusCount: vscode.l10n.t("Status"),
  // Unsynced tab
  unsyncedKindTicket: vscode.l10n.t("Ticket"),
  unsyncedKindNewTicket: vscode.l10n.t("New ticket"),
  unsyncedKindComment: vscode.l10n.t("Comment"),
  unsyncedKindFile: vscode.l10n.t("File"),
  discardAction: vscode.l10n.t("Discard"),
  discardPendingDraft: vscode.l10n.t("Discard draft"),
  discardLaterChangesAction: vscode.l10n.t("Discard later changes"),
  discardTitle: vscode.l10n.t("Discard unsynced local changes"),
  discardLaterChangesTitle: vscode.l10n.t("Discard later local changes and keep the recovery checkpoint"),
  moreActions: vscode.l10n.t("More actions"),
  abandonAction: vscode.l10n.t("Abandon sync and exclude…"),
  showAbandoned: vscode.l10n.t("Show abandoned items"),
  hideAbandoned: vscode.l10n.t("Hide abandoned items"),
  abandonedCount: vscode.l10n.t("Abandoned: {0}"),
  startNewTicketEdit: vscode.l10n.t("Load latest and start new edit"),
  deleteRetainedRecord: vscode.l10n.t("Delete retained record"),
  deleteAllAbandonedRecords: vscode.l10n.t("Delete all abandoned records"),
  processingRecord: vscode.l10n.t("Processing record"),
  syncAbandoned: vscode.l10n.t("Sync abandoned"),
  syncAllBtn: vscode.l10n.t("Sync all"),
  unsyncedCountLabel: vscode.l10n.t("Unsynced changes: {0}"),
  localPendingChanges: vscode.l10n.t("Local pending changes"),
  openPendingPreview: vscode.l10n.t("Open read-only copy"),
  selectAllUnsynced: vscode.l10n.t("Select all"),
  selectUnsyncedItem: vscode.l10n.t("Select {0}"),
  selectedCount: vscode.l10n.t("{0} selected"),
  syncSelectedBtn: vscode.l10n.t("Sync selected"),
  discardSelectedBtn: vscode.l10n.t("Discard selected"),
  selectionUnavailableReason: vscode.l10n.t("This item cannot be included in bulk actions."),
  // Comments tab
  commentsForTicket: vscode.l10n.t("Comments for ticket"),
  reloadComments: vscode.l10n.t("Refresh"),
  noTicketSelected: vscode.l10n.t("Select a ticket to view comments."),
  loadingComments: vscode.l10n.t("Loading comments…"),
  noComments: vscode.l10n.t("No comments."),
  unsyncedEditBadge: vscode.l10n.t("Unsynced edit"),
  unsyncedEditAriaLabel: vscode.l10n.t("Has unsynced edits"),
  // Settings tab — API key
  sectionApiKey: vscode.l10n.t("API Key"),
  apiKeyStatusSet: vscode.l10n.t("Configured"),
  apiKeyStatusNotSet: vscode.l10n.t("Not configured"),
  setApiKeyBtn: vscode.l10n.t("Set API Key"),
  changeApiKeyBtn: vscode.l10n.t("Change API Key"),
  clearApiKeyBtn: vscode.l10n.t("Clear API Key"),
  // Settings tab
  sectionConnection: vscode.l10n.t("Connection"),
  redmineUrlLabel: vscode.l10n.t("Redmine URL"),
  defaultProjectLabel: vscode.l10n.t("Default project"),
  requestTimeoutLabel: vscode.l10n.t("Request timeout (ms)"),
  ignoreSSLErrorsLabel: vscode.l10n.t("Ignore SSL certificate errors"),
  ignoreSSLErrorsWarning: vscode.l10n.t("Use only in trusted development environments."),
  sectionTickets: vscode.l10n.t("Ticket List"),
  includeChildProjectsLabel: vscode.l10n.t("Include child projects"),
  sectionEditor: vscode.l10n.t("Editor"),
  editorStorageDirectoryLabel: vscode.l10n.t("Storage directory"),
  defaultSubjectLabel: vscode.l10n.t("Default subject"),
  defaultDescriptionLabel: vscode.l10n.t("Default description"),
  defaultTrackerLabel: vscode.l10n.t("Default tracker"),
  defaultPriorityLabel: vscode.l10n.t("Default priority"),
  defaultStatusLabel: vscode.l10n.t("Default status"),
  defaultStartDateLabel: vscode.l10n.t("Default start date"),
  defaultDueDateLabel: vscode.l10n.t("Default due date"),
  resetEditorDefaults: vscode.l10n.t("Reset editor defaults"),
  sectionTicketFilter: vscode.l10n.t("Ticket filters"),
  filterAssigneeLabel: vscode.l10n.t("Assignee"),
  filterAssigneeAria: vscode.l10n.t("Assignee filter"),
  filterIncludeUnassignedLabel: vscode.l10n.t("Include unassigned"),
  filterStatusLabel: vscode.l10n.t("Status"),
  filterStatusAria: vscode.l10n.t("Status filter"),
  sectionSort: vscode.l10n.t("Sort"),
  sortFieldLabel: vscode.l10n.t("Sort field"),
  sortDefaultOption: vscode.l10n.t("Default"),
  sortPriority: vscode.l10n.t("Priority"),
  sortStatus: vscode.l10n.t("Status"),
  sortTracker: vscode.l10n.t("Tracker"),
  sortAssignee: vscode.l10n.t("Assignee"),
  sortDirectionLabel: vscode.l10n.t("Sort direction"),
  sortAsc: vscode.l10n.t("Ascending"),
  sortDesc: vscode.l10n.t("Descending"),
  sectionDueDate: vscode.l10n.t("Due date indicators"),
  sectionSync: vscode.l10n.t("Synchronization"),
  offlineSyncModeLabel: vscode.l10n.t("Offline sync mode"),
  offlineSyncAuto: vscode.l10n.t("Auto"),
  offlineSyncManual: vscode.l10n.t("Manual"),
  sectionDisplay: vscode.l10n.t("Display"),
  showStatusLabel: vscode.l10n.t("Show status"),
  showDueDateLabel: vscode.l10n.t("Show due date"),
  showTrackerLabel: vscode.l10n.t("Show tracker"),
  showPriorityLabel: vscode.l10n.t("Show priority"),
  showAssigneeLabel: vscode.l10n.t("Show assignee name"),
  followActiveEditorLabel: vscode.l10n.t("Follow active editor"),
  sectionGeneral: vscode.l10n.t("General"),
  ticketLimitLabel: vscode.l10n.t("Tickets per load"),
  resetSettings: vscode.l10n.t("Reset display settings"),
  sectionMaintenance: vscode.l10n.t("Maintenance"),
  dashboardCacheHeading: vscode.l10n.t("Dashboard Cache"),
  dashboardCacheDescription: vscode.l10n.t("Reload Dashboard data and metadata from Redmine. Local drafts and unsynced changes are preserved."),
  resetDashboardCache: vscode.l10n.t("Reset Dashboard Cache"),
  dashboardViewStateHeading: vscode.l10n.t("Dashboard View State"),
  dashboardViewStateDescription: vscode.l10n.t("Reset Dashboard layout and quick-filter preferences."),
  resetViewState: vscode.l10n.t("Reset View State"),
  maintenanceSafetyNote: vscode.l10n.t("Local drafts, unsynced changes, recovery data, and credentials are never removed by these actions."),
  viewStateReset: vscode.l10n.t("Dashboard view state reset."),
  // Project label
  projectNone: vscode.l10n.t("(none)"),
});
