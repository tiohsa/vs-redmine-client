import { getCurrentConnectionScope } from "../../../connection";
import { runWithConnectionScope } from "../../../redmine-api";
import { deleteIssue, getIssueDetail } from "../../../redmine-api";
import { updateComment } from "../../../redmine-api";
import { RedmineHttpError } from "../../../redmine-api";
import { assertCanDelete, getTicketIdsWithPendingChanges, runProtectedDelete } from "./dashboardDeletionProtection";
import { getPendingChangeReview } from "./dashboardPendingDeletionChanges";
import { confirmPendingChangeReview, DashboardDeletionService } from "../../../delete-redmine-items";
import type { DashboardStateStore } from "../DashboardStateStore";
import type { DashboardTicketService } from "./DashboardTicketService";
import type { DashboardCommentService } from "./DashboardCommentService";
import type { DashboardUnsyncedService } from "./DashboardUnsyncedService";

export function createDashboardDeletionService(deps: {
  store: DashboardStateStore;
  notifyError: (requestId: string, msg: string) => void;
  notifySuccess: (requestId: string, msg: string, level?: "success" | "info" | "warning") => void;
  revealUnsyncedView?: () => void;
  getBoundConnectionScope: () => string;
  ticketService: DashboardTicketService;
  commentService: DashboardCommentService;
  unsyncedService: DashboardUnsyncedService;
  cancelDetail: () => void;
}): DashboardDeletionService {
  return new DashboardDeletionService({
      getIssueDetail,
      deleteIssue,
      clearJournalNotes: (journalId) => updateComment(journalId, ""),
      getConnectionScope: getCurrentConnectionScope,
      withConnectionScope: runWithConnectionScope,
      getHttpStatusCode: (error) => error instanceof RedmineHttpError ? error.statusCode : undefined,
      getConnectionGeneration: () => getCurrentConnectionScope() === deps.getBoundConnectionScope()
        ? deps.store.getState().connectionGeneration
        : -1,
      assertCanDelete,
      runProtectedDelete,
      getPendingTicketIds: getTicketIdsWithPendingChanges,
      getPendingChangeReview,
      reviewPendingChanges: confirmPendingChangeReview,
      openUnsynced: (ids) => {
        deps.unsyncedService.revealPendingChanges(ids);
        deps.revealUnsyncedView?.();
      },
      refreshTickets: async (ticketIds) => {
        deps.ticketService.removeDeletedTickets(ticketIds);
        await deps.ticketService.loadTickets();
      },
      refreshComments: async (ticketId, commentId) => {
        deps.commentService.removeDeletedComment(ticketId, commentId);
        await deps.commentService.loadComments(ticketId);
      },
      clearSelectedTicket: (ticketId) => {
        if (deps.store.getState().selectedTicketId === ticketId) { deps.cancelDetail(); }
      },
      clearSelectedComment: (ticketId, commentId) => {
        const state = deps.store.getState();
        if (state.selectedTicketId === ticketId && state.comments.selectedCommentId === commentId) {
          deps.commentService.selectComment(ticketId, {});
        }
      },
      notifyError: deps.notifyError,
      notifySuccess: deps.notifySuccess,
    });
}
