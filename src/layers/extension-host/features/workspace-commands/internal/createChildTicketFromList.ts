import * as vscode from "vscode";
import {
  buildNewChildTicketDraftContent,
  buildNewTicketDraftContent,
} from "../../sync-core";
import { Ticket } from "../../../../../contracts/redmineTypes";
import { showError } from "../../shared-utils";
import { openNewTicketDraft } from "./createTicketFromList";

export const createChildTicketFromList = async (
  ticket?: Ticket,
): Promise<void> => {
  if (!ticket) {
    showError(vscode.l10n.t("Parent ticket is not available."));
    return;
  }

  const parentId = ticket.id;
  const projectId = ticket.projectId;
  if (!parentId || !projectId) {
    showError(vscode.l10n.t("Parent ticket is missing required information."));
    return;
  }

  await openNewTicketDraft({
    content: buildNewChildTicketDraftContent(
      ticket,
      buildNewTicketDraftContent({ projectId }),
    ),
    projectId,
  });
};
