import * as vscode from "vscode";
import { createChildTicketFromList } from "../commands/createChildTicketFromList";
import { createTicketFromMarkdownHeader } from "../commands/createTicketFromMarkdownHeader";
import { reloadTicketFromEditor } from "../commands/reloadTicket";
import { insertRedmineTicketFrontmatter } from "../commands/insertRedmineTicketFrontmatter";
import { VIEW_ID_DASHBOARD } from "../dashboard/dashboardProtocol";
import {
  CREATE_TICKET_FROM_MARKDOWN_HEADER_COMMAND,
  INSERT_REDMINE_TICKET_FRONTMATTER_COMMAND,
} from "./commandIds";
import { showTicketPreview } from "../views/ticketPreview";
import type { CommandDeps } from "./commandRegistry";
import { requireSelectedTicket } from "./dashboardCommandSelection";

export const registerTicketEditorCommands = (
  context: vscode.ExtensionContext,
  { commentsPresentation, dashboardProvider, ticketsPresentation }: Pick<CommandDeps, "commentsPresentation" | "dashboardProvider" | "ticketsPresentation">,
): void => {
  const getState = () => dashboardProvider.getStateSnapshot();
  const notifyTicketCreated = async (ticketId: number, connectionScope: string): Promise<void> => {
    if (ticketsPresentation.revealCreatedTickets) {
      await ticketsPresentation.revealCreatedTickets([ticketId], connectionScope);
    } else {
      ticketsPresentation.refresh();
    }
  };

  context.subscriptions.push(
    vscode.commands.registerCommand("redmine-client.searchTickets", async () => {
      try {
        await dashboardProvider.focusTicketSearch(() =>
          vscode.commands.executeCommand(`${VIEW_ID_DASHBOARD}.focus`),
        );
      } catch (error) {
        await vscode.window.showErrorMessage(
          error instanceof Error ? error.message : vscode.l10n.t("Could not focus the Dashboard search."),
        );
      }
    }),
    vscode.commands.registerCommand("redmine-client.reloadTicket", async () => {
      if (await reloadTicketFromEditor()) {
        ticketsPresentation.notifyChange();
      }
    }),
    vscode.commands.registerCommand(CREATE_TICKET_FROM_MARKDOWN_HEADER_COMMAND, async () => {
      await createTicketFromMarkdownHeader({ onTicketCreated: notifyTicketCreated });
    }),
    vscode.commands.registerCommand(INSERT_REDMINE_TICKET_FRONTMATTER_COMMAND, async () => {
      await insertRedmineTicketFrontmatter();
    }),
    vscode.commands.registerCommand("redmine-client.createTicketFromDashboard", async () => {
      await dashboardProvider.createNewTicketDraft();
    }),
    vscode.commands.registerCommand("redmine-client.toggleCompactMode", () => {
      dashboardProvider.toggleCompactMode();
    }),
    vscode.commands.registerCommand("redmine-client.createChildTicketFromList", async () => {
      const selected = requireSelectedTicket(getState(), "Dashboard から親チケットを選択してください。");
      if (!selected) { return; }
      await createChildTicketFromList(selected);
    }),
  );
};

export const registerTicketPreviewCommands = (
  context: vscode.ExtensionContext,
  { commentsPresentation, dashboardProvider }: Pick<CommandDeps, "commentsPresentation" | "dashboardProvider">,
): void => {
  const getState = () => dashboardProvider.getStateSnapshot();

  context.subscriptions.push(
    vscode.commands.registerCommand("redmine-client.openTicketPreview", async () => {
      const selected = requireSelectedTicket(getState(), "Dashboard からチケットを選択してください。");
      if (!selected) { return; }
      await showTicketPreview(selected);
      commentsPresentation.refreshForTicket(selected.id);
    }),
    vscode.commands.registerCommand("redmine-client.openExtraTicketEditor", async () => {
      const selected = requireSelectedTicket(getState(), "Dashboard からチケットを選択してください。");
      if (!selected) { return; }
      await showTicketPreview(selected, { kind: "extra" });
      commentsPresentation.refreshForTicket(selected.id);
    }),
  );
};
