import * as vscode from "vscode";
import { showError, showSuccess, showWarning } from "../../shared-utils";
import {
  getEditorContentType,
  getConnectionScopeForEditor,
  getTicketIdForEditor,
  setEditorDisplaySource,
} from "../../sync-core";
import { reloadTicketEditor } from "../../sync-core";
import { confirmReloadDiscard, hasLocalTicketChanges } from "../../sync-core";
import { TicketSaveResult } from "../../sync-core";
import {
  CONNECTION_SCOPE_MISMATCH_MESSAGE,
  getCurrentConnectionScope,
} from "../../connection";
import { runWithConnectionScope } from "../../redmine-api";

const notifyReloadResult = (result: TicketSaveResult): void => {
  if (result.status === "success") {
    showSuccess(vscode.l10n.t("Reloaded from Redmine."));
    return;
  }

  if (result.status === "conflict") {
    showWarning(vscode.l10n.t("Remote changes detected. Refresh before saving."));
    return;
  }

  showError(result.message);
};

export const reloadTicketFromEditor = async (): Promise<boolean> => {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    showError(vscode.l10n.t("Open a ticket editor before reloading."));
    return false;
  }

  if (getEditorContentType(editor) !== "ticket") {
    showError(vscode.l10n.t("Reload is only available for ticket editors."));
    return false;
  }

  const ticketId = getTicketIdForEditor(editor);
  if (!ticketId) {
    showError(vscode.l10n.t("Unable to resolve the ticket for this editor."));
    return false;
  }

  const operationScope = getConnectionScopeForEditor(editor);
  if (!operationScope || operationScope !== getCurrentConnectionScope()) {
    showError(CONNECTION_SCOPE_MISMATCH_MESSAGE);
    return false;
  }

  const discardLabel = vscode.l10n.t("Reload and Discard Changes");
  if (hasLocalTicketChanges(ticketId, editor, operationScope) && !await confirmReloadDiscard(
    vscode.l10n.t("Reloading from Redmine will discard your local ticket changes."),
    discardLabel,
  )) {
    return false;
  }

  const result = await runWithConnectionScope(
    operationScope,
    () => reloadTicketEditor({ ticketId, editor, operationScope }),
  );
  notifyReloadResult(result);
  if (result.status === "success") {
    setEditorDisplaySource(editor, "saved");
    return true;
  }
  return false;
};
