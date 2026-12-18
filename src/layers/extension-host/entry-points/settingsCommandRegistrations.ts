import * as vscode from "vscode";
import { configureOfflineSyncMode } from "../features/workspace-commands";
import { configureEditorDefaults } from "../features/ticket-workspace";
import { CONFIGURE_EDITOR_DEFAULTS_COMMAND, TICKET_SETTINGS_COMMANDS } from "./commandIds";
import type { CommandDeps } from "./commandDeps";

export const registerSettingsCommands = (
  context: vscode.ExtensionContext,
  { settingsPresentation }: Pick<CommandDeps, "settingsPresentation">,
): void => {
  context.subscriptions.push(
    vscode.commands.registerCommand(TICKET_SETTINGS_COMMANDS.offlineSyncMode, async () => {
      await configureOfflineSyncMode();
      settingsPresentation.refresh();
    }),
    vscode.commands.registerCommand(CONFIGURE_EDITOR_DEFAULTS_COMMAND, async () => {
      await configureEditorDefaults();
      settingsPresentation.refresh();
    }),
  );
};
