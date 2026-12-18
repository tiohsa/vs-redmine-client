import type * as vscode from "vscode";
import type { CommandDeps } from "./commandDeps";
import { registerListRefreshCommands, registerProjectSelectionCommands } from "./dashboardProjectCommands";
import { registerSyncCommands } from "./syncCommandRegistrations";
import { registerTicketEditorCommands, registerTicketPreviewCommands } from "./ticketCommandRegistrations";
import { registerCommentCommands } from "./commentCommandRegistrations";
import { registerBrowserCommands } from "./browserCommandRegistrations";
import { registerSettingsCommands } from "./settingsCommandRegistrations";
import { registerConnectionCommands } from "./connectionCommandRegistrations";

export type { CommandDeps } from "./commandDeps";

export const registerCommands = (
  context: vscode.ExtensionContext,
  deps: CommandDeps,
): void => {
  registerListRefreshCommands(context, deps);
  registerSyncCommands(context, deps);
  registerTicketEditorCommands(context, deps);
  registerProjectSelectionCommands(context, deps);
  registerCommentCommands(context, deps);
  registerTicketPreviewCommands(context, deps);
  registerBrowserCommands(context, deps);
  registerSettingsCommands(context, deps);
  registerConnectionCommands(context, deps);
};
