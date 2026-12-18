import * as vscode from "vscode";
import { addCommentFromList } from "../features/workspace-commands";
import { editComment } from "../features/workspace-commands";
import { reloadCommentFromEditor } from "../features/workspace-commands";
import type { CommandDeps } from "./commandDeps";
import { pickDashboardComment } from "./dashboardCommandSelection";

export const registerCommentCommands = (
  context: vscode.ExtensionContext,
  { dashboardProvider }: Pick<CommandDeps, "dashboardProvider">,
): void => {
  const getState = () => dashboardProvider.getStateSnapshot();

  context.subscriptions.push(
    vscode.commands.registerCommand("redmine-client.reloadComment", async () => {
      await reloadCommentFromEditor();
    }),
    vscode.commands.registerCommand("redmine-client.editComment", async () => {
      const comment = await pickDashboardComment(getState());
      if (!comment) {
        vscode.window.showErrorMessage(vscode.l10n.t("Select a comment in Dashboard before running."));
        return;
      }
      await editComment(comment);
    }),
    vscode.commands.registerCommand("redmine-client.addCommentFromComments", async () => {
      const ticketId = getState().selectedTicketId;
      await addCommentFromList(ticketId);
    }),
  );
};
