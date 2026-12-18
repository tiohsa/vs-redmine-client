import * as path from "path";
import * as vscode from "vscode";
import { setCommentDraft } from "../../../ticket-workspace";
import { setCommentDraftBody } from "../../../ticket-workspace";
import { extractCommentBody } from "../../../ticket-workspace";
import {
  isNewTicketDraftFilename,
  parseDirectTicketFilename,
  parseEditorFilename,
  parseNewCommentDraftFilename,
} from "../views/editorFilename";
import { formatTicketLabel } from "../views/ticketLabel";
import { parseTicketEditorContent } from "../views/ticketEditorContent";
import { setTicketDraftContent } from "../views/ticketDraftStore";
import {
  getCommentIdForEditor,
  getConnectionScopeForDocument,
  getConnectionScopeForEditor,
  resolveEditorConnectionScope,
  getEditorContentType,
  getTicketIdForDocument,
  getTicketIdForEditor,
  getTicketIdForUri,
  isTicketEditor,
  markEditorActive,
  NEW_TICKET_DRAFT_ID,
  registerCommentDocument,
  registerTicketDocument,
  removeTicketEditorByDocument,
} from "../views/ticketEditorRegistry";
import {
  EXISTING_TICKET_EDITOR_CONTEXT_KEY,
  isExistingTicketEditor,
  refreshTicketEditorContexts,
  resolveActiveCommentForEditor,
  resolveActiveTicketForEditor,
  TICKET_EDITOR_CONTEXT_KEY,
} from "./editorContextRefresh";
import type { SyncController } from "./syncController";
import { parseCommentUpdateFile, parseCommentUpdateFilename } from "../../../ticket-workspace";
import { createPendingDocumentChangeScheduler } from "./editorDocumentChangeScheduler";
import {
  clearCommentEditingFromDocument,
  updateCommentEditingStatusFromDocument,
  updateTicketDraftStatusFromDocument,
} from "./editorDocumentPreview";

export {
  clearCommentEditingFromDocument,
  updateCommentEditingStatusFromDocument,
  updateTicketDraftStatusFromDocument,
} from "./editorDocumentPreview";

export {
  EXISTING_TICKET_EDITOR_CONTEXT_KEY,
  isExistingTicketEditor,
  refreshTicketEditorContexts,
  resolveActiveCommentForEditor,
  resolveActiveTicketForEditor,
  TICKET_EDITOR_CONTEXT_KEY,
};

export const buildRegisterEditorDocument = (): (
  document: vscode.TextDocument,
) => void => {
  return (document: vscode.TextDocument): void => {
    if (document.uri.scheme !== "file" && document.uri.scheme !== "untitled") {
      return;
    }
    const existingTicketId =
      getTicketIdForDocument(document) ?? getTicketIdForUri(document.uri);
    if (existingTicketId !== undefined) {
      return;
    }

    const filename = path.basename(document.uri.path);
    const parsed = parseEditorFilename(filename);
    if (parsed) {
      if (parsed.type === "ticket") {
        registerTicketDocument(parsed.ticketId, document, "ticket", parsed.projectId);
      } else {
        registerCommentDocument(
          parsed.ticketId,
          parsed.commentId,
          document,
          parsed.projectId,
          resolveEditorConnectionScope(document.uri),
        );
      }
      return;
    }

    const commentUpdateIdentity =
      parseCommentUpdateFilename(filename) ??
      (document.uri.scheme === "untitled"
        ? parseCommentUpdateFilename(filename.replace(/^redmine-client-[a-f0-9]{16}-/i, ""))
        : undefined);
    if (commentUpdateIdentity) {
      const parsedComment = parseCommentUpdateFile(document.getText());
      registerCommentDocument(
        commentUpdateIdentity.issueId,
        commentUpdateIdentity.journalId,
        document,
        parsedComment?.fields.projectId,
        resolveEditorConnectionScope(document.uri),
      );
      return;
    }

    const draftTicketId = parseNewCommentDraftFilename(filename);
    if (draftTicketId) {
      const finalized = parseCommentUpdateFile(document.getText());
      if (finalized && finalized.fields.issueId === draftTicketId) {
        registerCommentDocument(
          finalized.fields.issueId,
          finalized.fields.journalId,
          document,
          finalized.fields.projectId,
          resolveEditorConnectionScope(document.uri),
        );
        return;
      }
      registerTicketDocument(draftTicketId, document, "commentDraft");
      return;
    }

    const directTicketId = parseDirectTicketFilename(filename);
    if (directTicketId !== undefined) {
      let projectId: number | undefined;
      try {
        const parsedContent = parseTicketEditorContent(document.getText(), {
          allowEmptyStatus: true,
          allowMissingMetadata: true,
          fallbackMetadata: {
            tracker: "",
            priority: "",
            status: "",
            due_date: "",
            children: [],
          },
          allowMissingSubject: true,
        });
        projectId = parsedContent.controlFields?.project_id;
      } catch {
        projectId = undefined;
      }
      registerTicketDocument(directTicketId, document, "ticket", projectId);
      return;
    }

    if (isNewTicketDraftFilename(filename)) {
      try {
        const parsedContent = parseTicketEditorContent(document.getText(), {
          allowMissingMetadata: true,
          fallbackMetadata: {
            tracker: "",
            priority: "",
            status: "",
            due_date: "",
            children: [],
          },
          allowMissingSubject: true,
        });
        const issueId = parsedContent.controlFields?.issue_id;
        const projectId = parsedContent.controlFields?.project_id;
        if (parsedContent.controlFields?.mode === "ticket-update" && typeof issueId === "number") {
          registerTicketDocument(issueId, document, "ticket", projectId);
          return;
        }
      } catch {
        // Ignore parse errors and fall back to new draft registration.
      }
      registerTicketDocument(NEW_TICKET_DRAFT_ID, document, "ticket");
    }
  };
};

export const buildUpdateTicketStatus = (
  statusBarItem: vscode.StatusBarItem,
): ((editor?: vscode.TextEditor) => void) => {
  return (editor?: vscode.TextEditor): void => {
    if (!editor || !isTicketEditor(editor)) {
      statusBarItem.hide();
      return;
    }
    const ticketId = getTicketIdForEditor(editor);
    if (!ticketId) {
      statusBarItem.hide();
      return;
    }
    statusBarItem.text = formatTicketLabel(ticketId);
    statusBarItem.tooltip = vscode.l10n.t("Redmine ticket");
    statusBarItem.show();
  };
};

export interface EditorEventDeps {
  registerEditorDocument: (document: vscode.TextDocument) => void;
  updateTicketStatus: (editor?: vscode.TextEditor) => void;
  notifyTicketChanged: () => void;
  sync: Pick<SyncController, "syncOnSave">;
  onActiveTicketChanged?: (ticketId: number, connectionScope?: string) => void;
  onActiveCommentChanged?: (
    target: { ticketId: number; commentId?: number; documentUri?: string },
    connectionScope?: string,
  ) => void;
}

export const registerEditorEvents = (
  context: Pick<vscode.ExtensionContext, "subscriptions">,
  deps: EditorEventDeps,
): void => {
  const {
    registerEditorDocument,
    updateTicketStatus,
    notifyTicketChanged,
    sync,
    onActiveTicketChanged,
    onActiveCommentChanged,
  } = deps;

  let previousActiveEditor = vscode.window.activeTextEditor;
  const documentChanges = createPendingDocumentChangeScheduler((document) => {
    if (
      updateTicketDraftStatusFromDocument(document) ||
      updateCommentEditingStatusFromDocument(document)
    ) {
      notifyTicketChanged();
    }
  });

  context.subscriptions.push({
    dispose: () => documentChanges.dispose(),
  });

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      documentChanges.flushAll();

      if (previousActiveEditor && isTicketEditor(previousActiveEditor)) {
        const ticketId = getTicketIdForEditor(previousActiveEditor);
        const contentType = getEditorContentType(previousActiveEditor);
        if (ticketId && contentType === "ticket" && previousActiveEditor.document.isDirty) {
          try {
            const parsed = parseTicketEditorContent(
              previousActiveEditor.document.getText(),
            );
            setTicketDraftContent(
              ticketId,
              parsed,
              getConnectionScopeForEditor(previousActiveEditor),
            );
            if (updateTicketDraftStatusFromDocument(previousActiveEditor.document)) {
              notifyTicketChanged();
            }
          } catch {
            // Ignore parse errors when swapping focus.
          }
        } else if (ticketId && contentType === "comment" && previousActiveEditor.document.isDirty) {
          const draft = extractCommentBody(previousActiveEditor.document.getText());
          const scope = getConnectionScopeForEditor(previousActiveEditor);
          const commentId = getCommentIdForEditor(previousActiveEditor);
          if (commentId) {
            setCommentDraftBody(commentId, draft, scope);
          } else {
            setCommentDraft(ticketId, draft, scope);
          }
        }
      }

      if (editor) {
        registerEditorDocument(editor.document);
        markEditorActive(editor);
      }

      previousActiveEditor = editor;
      refreshTicketEditorContexts(editor);
      updateTicketStatus(editor);
      const activeComment = resolveActiveCommentForEditor(editor);
      if (activeComment && onActiveCommentChanged) {
        onActiveCommentChanged(
          {
            ticketId: activeComment.ticketId,
            commentId: activeComment.commentId,
            documentUri: activeComment.documentUri,
          },
          activeComment.connectionScope,
        );
      } else {
        const activeTicket = resolveActiveTicketForEditor(editor);
        if (activeTicket) {
          onActiveTicketChanged?.(activeTicket.ticketId, activeTicket.connectionScope);
        }
      }
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.contentChanges.length > 0) {
        documentChanges.schedule(event.document);
      }
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidCloseTextDocument((document) => {
      documentChanges.clear(document.uri.toString());
      if (clearCommentEditingFromDocument(document)) {
        notifyTicketChanged();
      }
      removeTicketEditorByDocument(document);
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((document) => {
      registerEditorDocument(document);
      if (vscode.window.activeTextEditor?.document === document) {
        refreshTicketEditorContexts(vscode.window.activeTextEditor);
      }
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((document) => {
      sync.syncOnSave(document);
    }),
  );
};
