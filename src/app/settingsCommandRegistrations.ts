import * as vscode from "vscode";
import { configureOfflineSyncMode } from "../commands/offlineSyncMode";
import { configureEditorDefaults } from "../views/editorDefaultCommands";
import { CONFIGURE_EDITOR_DEFAULTS_COMMAND, TICKET_SETTINGS_COMMANDS } from "./commandIds";
import type { CommandDeps } from "./commandRegistry";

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
