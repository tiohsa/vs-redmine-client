import * as vscode from "vscode";

const CONFIG_SECTION = "redmine-client";

export const getSettings = (): vscode.WorkspaceConfiguration =>
  vscode.workspace.getConfiguration(CONFIG_SECTION);

export const resolveConfigurationTarget = (
  config: vscode.WorkspaceConfiguration,
  section: string,
): vscode.ConfigurationTarget =>
  config.inspect<unknown>(section)?.workspaceValue !== undefined
    ? vscode.ConfigurationTarget.Workspace
    : vscode.ConfigurationTarget.Global;

export const getBaseUrl = (): string =>
  getSettings().get<string>("baseUrl", "").trim();

export const getIgnoreSSLErrors = (): boolean =>
  getSettings().get<boolean>("ignoreSSLErrors", false);

export const getDefaultProjectId = (): string =>
  getSettings().get<string>("defaultProjectId", "").trim();

export const getIncludeChildProjects = (): boolean =>
  getSettings().get<boolean>("includeChildProjects", false);

export const getTicketListLimit = (): number =>
  getSettings().get<number>("ticketListLimit", 50);

export const getRequestTimeoutMs = (): number =>
  getSettings().get<number>("requestTimeoutMs", 30000);

export const getEditorStorageDirectory = (): string =>
  getSettings().get<string>("editorStorageDirectory", "").trim();

export type OfflineSyncMode = "auto" | "manual";

export const getOfflineSyncMode = (): OfflineSyncMode => {
  const value = getSettings().get<string>("offlineSyncMode", "auto");
  return value === "manual" ? "manual" : "auto";
};

export const setOfflineSyncMode = async (mode: OfflineSyncMode): Promise<void> => {
  await getSettings().update(
    "offlineSyncMode",
    mode,
    vscode.ConfigurationTarget.Workspace,
  );
};

export const getTicketListShowStatus = (): boolean =>
  getSettings().get<boolean>("ticketList.showStatus", true);

export const getTicketListShowDueDate = (): boolean =>
  getSettings().get<boolean>("ticketList.showDueDate", true);

export const getTicketListShowTracker = (): boolean =>
  getSettings().get<boolean>("ticketList.showTracker", true);

export const getTicketListShowPriority = (): boolean =>
  getSettings().get<boolean>("ticketList.showPriority", true);

export const getTicketListShowAssignee = (): boolean =>
  getSettings().get<boolean>("ticketList.showAssignee", true);

export const getTicketListFollowActiveEditor = (): boolean =>
  getSettings().get<boolean>("ticketList.followActiveEditor", false);

export const EDITOR_DEFAULT_FIELDS = [
  "subject",
  "description",
  "tracker",
  "priority",
  "status",
  "start_date",
  "due_date",
] as const;

export type EditorDefaultField = (typeof EDITOR_DEFAULT_FIELDS)[number];
