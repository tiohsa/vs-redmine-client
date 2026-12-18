import * as vscode from "vscode";
import { getCurrentConnectionScope } from "../features/connection";
import { setApiKeyForScope, clearApiKey, getApiKeyStatus } from "../features/connection";
import { showError, showSuccess } from "../features/shared-utils";
import { assignEditorConnectionScope, isTicketEditor } from "../features/sync-core";
import type { CommandDeps } from "./commandDeps";

export const registerConnectionCommands = (
  context: vscode.ExtensionContext,
  { settingsPresentation }: Pick<CommandDeps, "settingsPresentation">,
): void => {
  context.subscriptions.push(
    vscode.commands.registerCommand("redmine-client.assignEditorToCurrentConnection", () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || !isTicketEditor(editor)) {
        showError(vscode.l10n.t("Open a Redmine editor before assigning its connection."));
        return;
      }
      assignEditorConnectionScope(editor);
      showSuccess(vscode.l10n.t("Editor assigned to the current Redmine connection."));
    }),
    vscode.commands.registerCommand("redmine-client.setApiKey", async () => {
      const connectionScope = getCurrentConnectionScope();
      const key = await vscode.window.showInputBox({
        prompt: vscode.l10n.t("Enter Redmine API key"),
        password: true,
        placeHolder: vscode.l10n.t("Redmine API key"),
      });
      if (key === undefined) {
        return;
      }
      await setApiKeyForScope(connectionScope, key);
      settingsPresentation.refresh();
      showSuccess(vscode.l10n.t("API key saved to secure storage."));
    }),
    vscode.commands.registerCommand("redmine-client.clearApiKey", async () => {
      await clearApiKey();
      settingsPresentation.refresh();
      showSuccess(vscode.l10n.t("API key removed."));
    }),
    vscode.commands.registerCommand("redmine-client.showApiKeyStatus", async () => {
      const status = await getApiKeyStatus();
      const messages: Record<typeof status, string> = {
        secret: vscode.l10n.t("API key is stored in secure storage."),
        none: vscode.l10n.t("API key is not configured."),
      };
      vscode.window.showInformationMessage(messages[status]);
    }),
  );
};
