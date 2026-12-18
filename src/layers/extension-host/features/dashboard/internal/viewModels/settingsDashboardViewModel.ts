import { TicketListSettings } from "../../../ticket-workspace";
import {
  getBaseUrl,
  getDefaultProjectId,
  getEditorStorageDirectory,
  getIgnoreSSLErrors,
  getIncludeChildProjects,
  getOfflineSyncMode,
  getRequestTimeoutMs,
  getTicketListLimit,
  getTicketListShowDueDate,
  getTicketListShowPriority,
  getTicketListShowAssignee,
  getTicketListShowStatus,
  getTicketListShowTracker,
  getTicketListFollowActiveEditor,
} from "../../../connection";
import { isApiKeyConfigured } from "../../../connection";
import { getTicketEditorDefaults } from "../../../ticket-workspace";
import type { DashboardTicketSettingsViewModel } from "../../../../../../contracts/dashboardProtocol";

export const buildSettingsDashboardViewModel = (
  settings: TicketListSettings,
): DashboardTicketSettingsViewModel => ({
  filters: { ...settings.filters },
  sort: { ...settings.sort },
  dueDate: { ...settings.dueDate },
  baseUrl: getBaseUrl(),
  defaultProjectId: getDefaultProjectId(),
  requestTimeoutMs: getRequestTimeoutMs(),
  ignoreSSLErrors: getIgnoreSSLErrors(),
  includeChildProjects: getIncludeChildProjects(),
  offlineSyncMode: getOfflineSyncMode(),
  ticketListLimit: getTicketListLimit(),
  showStatus: getTicketListShowStatus(),
  showDueDate: getTicketListShowDueDate(),
  showTracker: getTicketListShowTracker(),
  showPriority: getTicketListShowPriority(),
  showAssignee: getTicketListShowAssignee(),
  followActiveEditor: getTicketListFollowActiveEditor(),
  editorStorageDirectory: getEditorStorageDirectory(),
  editorDefaults: (() => {
    const defaults = getTicketEditorDefaults();
    return {
      subject: defaults.subject,
      description: defaults.description,
      tracker: defaults.metadata.tracker,
      priority: defaults.metadata.priority,
      status: defaults.metadata.status,
      start_date: defaults.metadata.start_date ?? "",
      due_date: defaults.metadata.due_date,
    };
  })(),
  apiKeyStatus: isApiKeyConfigured() ? "set" : "notSet",
});
