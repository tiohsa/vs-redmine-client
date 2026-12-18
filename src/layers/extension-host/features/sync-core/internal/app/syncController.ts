import * as vscode from "vscode";
import { syncEditorToRedmine } from "../commands/syncToRedmine";
import { handleConflict, handleCommentConflict } from "../views/conflictResolver";
import { shouldRefreshComments } from "../views/commentSaveSync";
import { isSaveSyncSuppressed } from "../../../ticket-workspace";
import type { NotificationController } from "./notificationController";
import { performSyncOnSave } from "./saveSyncExecutor";
import { scheduleSave } from "../../../save-queue";
import { getCurrentConnectionScope } from "../../../connection";
import { logOperation } from "../../../shared-utils";
import {
  getConnectionScopeForEditor,
  getProjectIdForEditor,
  getTicketIdForEditor,
  NEW_TICKET_DRAFT_ID,
} from "../views/ticketEditorRegistry";
import { renameSyncedNewTicketFileIfEligible } from "../views/ticketSync/ticketEditorRewrite";
import { refreshTicketEditorContexts } from "./editorContextRefresh";
import type {
  CommentPresentationPort,
  TicketPresentationPort,
  UnsyncedPresentationPort,
} from "./presentationPorts";
import type { SyncEngine } from "./syncEngine";
import type { OfflineSyncMode } from "../../../connection";

export type SyncStatus = "uploaded" | "merged" | "noChange" | "conflict" | "failed";

const toSyncStatus = (s: string): SyncStatus =>
  s === "updated" || s === "created" || s === "success"
    ? "uploaded"
    : s === "merged"
      ? "merged"
    : s === "noChange" || s === "no_change"
      ? "noChange"
      : s === "conflict"
        ? "conflict"
        : "failed";

export interface SyncControllerDeps {
  ticketsPresentation: TicketPresentationPort;
  commentsPresentation: CommentPresentationPort;
  unsyncedPresentation: UnsyncedPresentationPort;
  notifications: NotificationController;
  registerEditorDocument: (document: vscode.TextDocument) => void;
  syncEngine: Pick<SyncEngine, "syncOne"> & Partial<Pick<SyncEngine, "syncTicketEditor">>;
  offlineSyncMode?: OfflineSyncMode;
}

export interface SyncController {
  updateTicketListSubject: (ticketId: number, subject: string) => void;
  syncEditorAndNotify: (editor: vscode.TextEditor) => Promise<SyncStatus>;
  syncOnSave: (document: vscode.TextDocument) => void;
}

export const createSyncController = (deps: SyncControllerDeps): SyncController => {
  const { ticketsPresentation, commentsPresentation, unsyncedPresentation, notifications } = deps;

  const updateTicketListSubject = (ticketId: number, subject: string): void => {
    ticketsPresentation.updateTicketSubject(ticketId, subject);
  };

  const syncEditorAndNotify = async (editor: vscode.TextEditor): Promise<SyncStatus> => {
    try {
      const wasNewTicketDraft = getTicketIdForEditor(editor) === NEW_TICKET_DRAFT_ID;
      const oldUri = editor.document.uri;
      const operationScope = getConnectionScopeForEditor(editor) ?? getCurrentConnectionScope();
      let createdTicketId: number | undefined;
      const syncResult = await syncEditorToRedmine(editor, {
        trigger: "explicit",
        onSubjectUpdated: updateTicketListSubject,
        onTicketCreated: (ticketId) => {
          createdTicketId = ticketId;
        },
        onCommentsRefresh: (ticketId) => commentsPresentation.refreshForTicket(ticketId),
        syncEngine: deps.syncEngine,
      });
      if (!syncResult) {
        return "failed";
      }
      if (syncResult.kind === "ticket") {
        let result = syncResult.result;
        if (result.status === "conflict" && result.conflictContext) {
          result = await handleConflict(
            result,
            editor,
            undefined,
            getConnectionScopeForEditor(editor),
            deps.syncEngine,
          );
        }
        notifications.notifyTicketSaveResult(result);
        if (result.status === "created") {
          const createdId = createdTicketId ?? getTicketIdForEditor(editor);
          if (wasNewTicketDraft && createdId && createdId > 0) {
            await renameSyncedNewTicketFileIfEligible({
              oldUri,
              ticketId: createdId,
              projectId: getProjectIdForEditor(editor),
              connectionScope: operationScope,
            });
          }
          refreshTicketEditorContexts(vscode.window.activeTextEditor);
          if (createdId && createdId > 0 && ticketsPresentation.revealCreatedTickets) {
            await ticketsPresentation.revealCreatedTickets([createdId], operationScope).catch(() => undefined);
          } else {
            ticketsPresentation.refresh();
          }
        } else {
          ticketsPresentation.notifyChange();
        }
        return toSyncStatus(result.status);
      } else {
        let result = syncResult.result;
        if (result.status === "conflict" && result.conflictContext) {
          result = await handleCommentConflict(
            result,
            editor,
            getConnectionScopeForEditor(editor),
            deps.syncEngine,
          );
        }
        notifications.notifyCommentSaveResult(result);
        if (
          result.status === "created" &&
          result.commentId !== undefined &&
          result.commentId > 0 &&
          commentsPresentation.revealCreatedComment
        ) {
          await commentsPresentation
            .revealCreatedComment(syncResult.ticketId, result.commentId, operationScope)
            .catch(() => undefined);
        } else if (shouldRefreshComments(result.status)) {
          commentsPresentation.refreshForTicket(syncResult.ticketId);
        }
        return toSyncStatus(result.status);
      }
    } catch {
      return "failed";
    }
  };

  const handleSyncOnSave = async (document: vscode.TextDocument, savedContent: string): Promise<void> => {
    const editor =
      vscode.window.visibleTextEditors.find((candidate) => candidate.document === document) ??
      (vscode.window.activeTextEditor?.document === document
        ? vscode.window.activeTextEditor
        : undefined);
    await performSyncOnSave(document, editor, {
      ticketsPresentation,
      commentsPresentation,
      unsyncedPresentation,
      notifications,
      updateTicketListSubject,
      syncEngine: deps.syncEngine,
      offlineSyncMode: deps.offlineSyncMode,
    }, savedContent);
  };

  const syncOnSave = (document: vscode.TextDocument): void => {
    // untitled→file 保存時に onDidOpenTextDocument より先に発火するケースがあるため明示的に登録する。
    deps.registerEditorDocument(document);
    const uriString = document.uri.toString();

    // suppressSaveSync が有効な場合はスキップ（applyEditorContent 後の自動保存など）
    if (isSaveSyncSuppressed(uriString)) {
      return;
    }

    const savedContent = document.getText();
    scheduleSave(uriString, () => handleSyncOnSave(document, savedContent), async (error, uri) => {
      logOperation({
        operation_type: "saveSync.failed",
        request_time: new Date().toISOString(),
        message: `${uri}: ${error instanceof Error ? error.message : String(error)}`,
      });
      // The queue observes this Promise independently of subsequent saves.
      await vscode.window.showErrorMessage(vscode.l10n.t("Save synchronization failed."));
    });
  };

  return { updateTicketListSubject, syncEditorAndNotify, syncOnSave };
};
