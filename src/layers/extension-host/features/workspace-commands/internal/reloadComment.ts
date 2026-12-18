import * as vscode from "vscode";
import { showError, showSuccess, showWarning } from "../../shared-utils";
import {
  getCommentIdForEditor,
  getConnectionScopeForEditor,
  getEditorContentType,
  getTicketIdForEditor,
  setEditorDisplaySource,
} from "../../sync-core";
import { reloadCommentEditor } from "../../sync-core";
import { confirmReloadDiscard, hasLocalCommentChanges } from "../../sync-core";
import { CommentSaveResult } from "../../sync-core";
import {
  CONNECTION_SCOPE_MISMATCH_MESSAGE,
  getCurrentConnectionScope,
} from "../../connection";
import { runWithConnectionScope } from "../../redmine-api";

const notifyReloadResult = (result: CommentSaveResult): void => {
  if (result.status === "success") {
    showSuccess(vscode.l10n.t("Comment reloaded from Redmine."));
    return;
  }

  if (result.status === "conflict") {
    showWarning(vscode.l10n.t("Remote changes detected. Refresh before saving."));
    return;
  }

  showError(result.message);
};

export const reloadCommentFromEditor = async (): Promise<void> => {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    showError(vscode.l10n.t("Open a comment editor before reloading."));
    return;
  }

  if (getEditorContentType(editor) !== "comment") {
    showError(vscode.l10n.t("Reload is only available for comment editors."));
    return;
  }

  const ticketId = getTicketIdForEditor(editor);
  const commentId = getCommentIdForEditor(editor);
  if (!ticketId || !commentId) {
    showError(vscode.l10n.t("Unable to resolve the comment for this editor."));
    return;
  }

  const operationScope = getConnectionScopeForEditor(editor);
  if (!operationScope || operationScope !== getCurrentConnectionScope()) {
    showError(CONNECTION_SCOPE_MISMATCH_MESSAGE);
    return;
  }

  const discardLabel = vscode.l10n.t("Reload and Discard Changes");
  if (hasLocalCommentChanges(commentId, editor, operationScope) && !await confirmReloadDiscard(
    vscode.l10n.t("Reloading from Redmine will discard your local comment changes."),
    discardLabel,
  )) {
    return;
  }

  const result = await runWithConnectionScope(
    operationScope,
    () => reloadCommentEditor({ ticketId, commentId, editor, operationScope }),
  );
  notifyReloadResult(result);
  if (result.status === "success") {
    setEditorDisplaySource(editor, "saved");
  }
};
