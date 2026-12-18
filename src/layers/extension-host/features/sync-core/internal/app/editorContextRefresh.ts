import * as vscode from "vscode";
import {
  getCommentIdForEditor,
  getConnectionScopeForEditor,
  getEditorContentType,
  getTicketIdForEditor,
  isTicketEditor,
  NEW_TICKET_DRAFT_ID,
} from "../views/ticketEditorRegistry";
import { setViewContext } from "../../../ticket-workspace";

export const TICKET_EDITOR_CONTEXT_KEY = "redmine-client.isTicketEditor";
export const EXISTING_TICKET_EDITOR_CONTEXT_KEY = "redmine-client.isExistingTicketEditor";

export const isExistingTicketEditor = (editor?: vscode.TextEditor): boolean => {
  if (!editor || !isTicketEditor(editor)) {
    return false;
  }
  const contentType = getEditorContentType(editor);
  if (contentType !== "ticket" && contentType !== "comment" && contentType !== "commentDraft") {
    return false;
  }
  const ticketId = getTicketIdForEditor(editor);
  return ticketId !== undefined && ticketId !== NEW_TICKET_DRAFT_ID && ticketId > 0;
};

export const resolveActiveTicketForEditor = (
  editor?: vscode.TextEditor,
): { ticketId: number; connectionScope?: string } | undefined => {
  if (!editor || !isExistingTicketEditor(editor)) {
    return undefined;
  }
  const ticketId = getTicketIdForEditor(editor);
  if (ticketId === undefined || ticketId <= 0) {
    return undefined;
  }
  return {
    ticketId,
    connectionScope: getConnectionScopeForEditor(editor),
  };
};

export const resolveActiveCommentForEditor = (
  editor?: vscode.TextEditor,
): { ticketId: number; commentId?: number; documentUri?: string; connectionScope?: string } | undefined => {
  if (!editor || !isExistingTicketEditor(editor)) {
    return undefined;
  }
  const contentType = getEditorContentType(editor);
  if (contentType !== "comment" && contentType !== "commentDraft") {
    return undefined;
  }
  const ticketId = getTicketIdForEditor(editor);
  if (ticketId === undefined || ticketId <= 0) {
    return undefined;
  }
  const commentId = contentType === "comment" ? getCommentIdForEditor(editor) : undefined;
  return {
    ticketId,
    ...(commentId !== undefined && commentId > 0 ? { commentId } : {}),
    documentUri: editor.document.uri.toString(),
    connectionScope: getConnectionScopeForEditor(editor),
  };
};

export const refreshTicketEditorContexts = (
  editor: vscode.TextEditor | undefined = vscode.window.activeTextEditor,
): void => {
  void setViewContext(TICKET_EDITOR_CONTEXT_KEY, !!editor && isTicketEditor(editor));
  void setViewContext(EXISTING_TICKET_EDITOR_CONTEXT_KEY, isExistingTicketEditor(editor));
};
