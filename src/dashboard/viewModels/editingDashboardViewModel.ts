import * as vscode from "vscode";
import { getCurrentConnectionScope } from "../../config/connectionScope";
import { getPrimaryEffectForRevision, isRejectedTicketCreate } from "../../app/syncEffects";
import type { Ticket } from "../../redmine/types";
import { getCommentDraftState, getPendingCommentDraftTicketIds } from "../../views/commentDraftStore";
import { getActiveEditingComments, getCommentEdit, getCommentEditDrafts, isCommentEditing } from "../../views/commentEditStore";
import { extractCommentBody } from "../../views/commentUpdateFile";
import { evaluateOfflineSyncPolicy, getOfflineSyncQueue, isAbandoned, sameDocumentIdentity } from "../../views/offlineSyncStore";
import { getPendingTicketDraftIds, getTicketDraftContent } from "../../views/ticketDraftStore";
import { getAllEditorRecords, getTicketEditors } from "../../views/ticketEditorRegistry";
import { getTicketSummary } from "../../views/ticketSummaryStore";
import type { DashboardEditingItem, DashboardSyncState } from "../dashboardProtocol";
import { getCommentDraftTargetId } from "../services/dashboardPendingDeletionChanges";
import { extractNewTicketDraftSubject, resolveTicketSyncState } from "./ticketDashboardViewModel";

const snippetFromBody = (body: string | undefined): string | undefined => {
  if (!body) {
    return undefined;
  }
  const firstLine = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) {
    return undefined;
  }
  return firstLine.length > 80 ? `${firstLine.slice(0, 77)}...` : firstLine;
};

const formatTicketDetailSummary = (ticketId: number, snippet?: string): string | undefined => {
  const parts = [getTicketSummary(ticketId), snippet].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" · ") : undefined;
};

const resolveNewTicketSyncState = (
  entry: ReturnType<typeof getOfflineSyncQueue>["newTickets"][number],
): DashboardSyncState => {
  const policy = evaluateOfflineSyncPolicy(entry);
  if (policy.lifecycle === "commit_unknown") {
    return "CommitUnknown";
  }
  if (policy.lifecycle === "recovery_pending") {
    return "RecoveryPending";
  }
  const primary = getPrimaryEffectForRevision(entry);
  if ((primary && isRejectedTicketCreate(primary)) || Boolean(entry.preparationFailure)) {
    return "Failed";
  }
  return "Draft";
};

const collectNewTicketEditingItems = (scope: string): DashboardEditingItem[] => {
  const queue = getOfflineSyncQueue(scope);
  const items: DashboardEditingItem[] = [];
  for (const entry of queue.newTickets) {
    if (isAbandoned(entry) || entry.createdIssueId !== undefined || !entry.documentUri) {
      continue;
    }
    const syncState = resolveNewTicketSyncState(entry);
    if (syncState !== "Draft" && syncState !== "Dirty") {
      continue;
    }
    const openDoc = vscode.workspace.textDocuments.find((doc) =>
      sameDocumentIdentity(doc.uri.toString(), entry.documentUri),
    );
    const content = openDoc ? openDoc.getText() : entry.content;
    const subject = extractNewTicketDraftSubject(content) || vscode.l10n.t("New ticket");
    items.push({
      id: `newTicket:${entry.queueId}`,
      kind: "newTicket",
      label: `#NEW ${subject}`,
      queueId: entry.queueId,
      documentUri: entry.documentUri,
      syncState,
    });
  }
  return items;
};

const resolveExistingTicketSubject = (
  ticketId: number,
  scope: string,
  tickets?: readonly Ticket[],
): string | undefined =>
  getTicketDraftContent(ticketId, scope)?.subject.trim() ||
  tickets?.find((ticket) => ticket.id === ticketId)?.subject.trim() ||
  getTicketSummary(ticketId)?.trim() ||
  undefined;

const collectExistingTicketEditingItems = (
  scope: string,
  tickets?: readonly Ticket[],
): DashboardEditingItem[] => {
  const candidateIds = new Set<number>();
  for (const id of getPendingTicketDraftIds(scope)) {
    if (Number.isInteger(id) && id > 0) {
      candidateIds.add(id);
    }
  }
  for (const record of getAllEditorRecords()) {
    if (record.connectionScope === scope && record.contentType === "ticket" && record.ticketId > 0) {
      candidateIds.add(record.ticketId);
    }
  }
  const items: DashboardEditingItem[] = [];
  for (const ticketId of Array.from(candidateIds).sort((a, b) => b - a)) {
    if (resolveTicketSyncState(ticketId) !== "Dirty") {
      continue;
    }
    const subject = resolveExistingTicketSubject(ticketId, scope, tickets);
    const openRecord = getTicketEditors(ticketId, scope).find((record) => record.contentType === "ticket");
    items.push({
      id: `ticket:${ticketId}`,
      kind: "ticket",
      label: subject ? `#${ticketId} ${subject}` : `#${ticketId}`,
      ticketId,
      ...(openRecord ? { documentUri: openRecord.uri } : {}),
      syncState: "Dirty",
    });
  }
  return items;
};

const collectExistingCommentEditingItems = (scope: string): DashboardEditingItem[] => {
  const queue = getOfflineSyncQueue(scope);
  const candidates = new Map<string, { ticketId: number; commentId: number; body?: string }>();
  for (const entry of getActiveEditingComments(scope)) {
    candidates.set(`${entry.ticketId}:${entry.commentId}`, {
      ticketId: entry.ticketId,
      commentId: entry.commentId,
      body: entry.body,
    });
  }
  for (const edit of getCommentEditDrafts(scope)) {
    const key = `${edit.ticketId}:${edit.commentId}`;
    if (!candidates.has(key)) {
      candidates.set(key, {
        ticketId: edit.ticketId,
        commentId: edit.commentId,
        body: edit.draftBody,
      });
    }
  }

  const items: DashboardEditingItem[] = [];
  for (const candidate of candidates.values()) {
    const queuedEntry = queue.comments.find(
      (entry) =>
        entry.ticketId === candidate.ticketId &&
        entry.commentId === candidate.commentId &&
        !isAbandoned(entry),
    );
    const editState = getCommentEdit(candidate.commentId, scope);
    const activelyEditing = isCommentEditing(
      candidate.ticketId,
      candidate.commentId,
      scope,
      queuedEntry?.body,
    );
    const hasUnsavedOrDraftDiff =
      editState?.draftBody !== undefined &&
      editState.draftBody !== editState.baseBody &&
      editState.draftBody !== queuedEntry?.body;
    if (!activelyEditing && !hasUnsavedOrDraftDiff) {
      continue;
    }
    const openRecord = getTicketEditors(candidate.ticketId, scope).find(
      (record) => record.contentType === "comment" && record.commentId === candidate.commentId,
    );
    const bodyText = candidate.body ?? editState?.draftBody;
    items.push({
      id: `comment:${candidate.ticketId}:${candidate.commentId}`,
      kind: "comment",
      label: `#${candidate.ticketId} ${vscode.l10n.t("Comment #{0} update", candidate.commentId)}`,
      detail: formatTicketDetailSummary(candidate.ticketId, snippetFromBody(bodyText)),
      ticketId: candidate.ticketId,
      commentId: candidate.commentId,
      ...(openRecord ? { documentUri: openRecord.uri } : {}),
      syncState: "Dirty",
    });
  }
  return items;
};

const collectNewCommentDraftEditingItems = (scope: string): DashboardEditingItem[] => {
  const queue = getOfflineSyncQueue(scope);
  const items: DashboardEditingItem[] = [];
  const seenTicketIds = new Set<number>();

  for (const record of getAllEditorRecords()) {
    if (record.connectionScope !== scope || record.contentType !== "commentDraft" || record.ticketId <= 0) {
      continue;
    }
    const doc = vscode.workspace.textDocuments.find((candidate) =>
      sameDocumentIdentity(candidate.uri.toString(), record.uri),
    );
    if (!doc) {
      continue;
    }
    const body = extractCommentBody(doc.getText());
    if (!doc.isDirty && body.trim().length === 0) {
      continue;
    }
    const matchingQueued = queue.comments.find(
      (entry) =>
        entry.ticketId === record.ticketId &&
        entry.commentId === undefined &&
        !isAbandoned(entry) &&
        sameDocumentIdentity(entry.documentUri, record.uri),
    );
    if (matchingQueued && matchingQueued.body === body) {
      continue;
    }
    seenTicketIds.add(record.ticketId);
    items.push({
      id: `comment-draft:${record.ticketId}:${record.uri}`,
      kind: "comment",
      label: `#${record.ticketId} ${vscode.l10n.t("New comment")}`,
      detail: formatTicketDetailSummary(record.ticketId, snippetFromBody(body)),
      ticketId: record.ticketId,
      documentUri: record.uri,
      syncState: "Draft",
    });
  }

  for (const ticketId of getPendingCommentDraftTicketIds(scope)) {
    if (seenTicketIds.has(ticketId)) {
      continue;
    }
    const draft = getCommentDraftState(ticketId, scope);
    if (!draft || draft.status !== "Draft" || getCommentDraftTargetId(ticketId, draft) !== undefined) {
      continue;
    }
    items.push({
      id: `comment-draft:${ticketId}:stored`,
      kind: "comment",
      label: `#${ticketId} ${vscode.l10n.t("New comment")}`,
      detail: formatTicketDetailSummary(ticketId, snippetFromBody(draft.body)),
      ticketId,
      syncState: "Draft",
    });
  }
  return items;
};

/** 現在の接続先スコープで編集中の全アイテム（新規下書き・既存チケット・コメント）を収集する */
export const buildEditingDashboardItems = (options?: {
  tickets?: readonly Ticket[];
}): DashboardEditingItem[] => {
  const scope = getCurrentConnectionScope();
  return [
    ...collectNewTicketEditingItems(scope),
    ...collectExistingTicketEditingItems(scope, options?.tickets),
    ...collectExistingCommentEditingItems(scope),
    ...collectNewCommentDraftEditingItems(scope),
  ];
};
