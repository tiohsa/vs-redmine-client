import * as vscode from "vscode";
import { getOfflineSyncMode } from "../../../../connection";
import type { IssueDetailResult } from "../../../../redmine-api";
import type { TicketUpdateFields } from "../../../../../../../contracts/redmineTypes";
import { resolveEditorBaseDir } from "../../../../shared-utils";
import { processMarkdownImageUploads } from "../../../../shared-utils";
import { applyEditorContent } from "../ticketPreview";
import { setEditorProjectId } from "../ticketEditorRegistry";
import {
  buildTicketEditorContent,
  parseTicketEditorContent,
} from "../ticketEditorContent";
import { getTicketDraft, markDraftStatus, updateDraftAfterSave } from "../ticketDraftStore";
import type { IssueMetadata } from "../../../../ticket-workspace";
import type { TicketSaveResult } from "../ticketSaveTypes";
import { computeChanges, computeMetadataChanges, resolveMetadataForCreate, resolveMetadataUpdates } from "./ticketMetadataResolver";
import { handleTicketUploadFailure, resolveUploadSummary } from "./ticketImageUploadSync";
import { queueTicketDraft } from "./ticketQueueSync";
import { buildResult, mapErrorToResult } from "./ticketSyncResult";
import { defaultDeps, defaultReloadDeps } from "./ticketSyncDeps";
import { createChildTickets, splitUniqueChildren } from "./ticketChildCreateSync";
import type { TicketReloadDependencies, TicketSaveDependencies } from "./types";
import { buildTicketPreviewContent } from "../ticketPreview";
import { editorContentFromTicket, metadataFromTicket } from "./ticketRemoteContent";
import { containsConflictMarkers } from "../../../../shared-utils";

export interface SyncTicketDraftInput {
  operationScope?: string;
  ticketId: number;
  content: string;
  editor?: vscode.TextEditor;
  documentUri?: vscode.Uri;
  deps?: Partial<TicketSaveDependencies>;
  onSubjectUpdated?: (ticketId: number, subject: string) => void;
}

export interface ReloadTicketEditorInput {
  operationScope?: string;
  ticketId: number;
  editor: vscode.TextEditor;
  deps?: TicketReloadDependencies;
}

export const syncTicketDraft = async (
  input: SyncTicketDraftInput,
): Promise<TicketSaveResult> => {
  if (getOfflineSyncMode() === "manual") {
    return queueTicketDraft(input);
  }
  const deps = { ...defaultDeps, ...input.deps };
  const draft = getTicketDraft(input.ticketId, input.operationScope);
  if (!draft) {
    return buildResult("failed", "Missing draft state for ticket.");
  }
  if (containsConflictMarkers(input.content)) {
    return buildResult("failed", vscode.l10n.t("Resolve all merge conflict markers before syncing."));
  }

  let parsed;
  try {
    parsed = parseTicketEditorContent(input.content, {
      allowMissingMetadata: true,
      fallbackMetadata: draft.baseMetadata,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid metadata.";
    return buildResult("failed", message);
  }

  let subject = parsed.subject || draft.baseSubject;
  const uploadResult = await processMarkdownImageUploads({
    content: parsed.description,
    baseDir: resolveEditorBaseDir({ editor: input.editor, documentUri: input.documentUri }),
    uploadFile: deps.uploadFile,
  });
  const failureResult = handleTicketUploadFailure(uploadResult.summary);
  if (failureResult) {
    return failureResult;
  }
  const uploadSummary = resolveUploadSummary(uploadResult.summary);
  let description = uploadResult.content;
  let metadata = parsed.metadata;
  const children = metadata.children ?? [];
  const { uniqueChildren, duplicateChildren } = splitUniqueChildren(children);
  const contentChanges = computeChanges(
    draft.baseSubject,
    draft.baseDescription,
    subject,
    description,
  );
  const metadataChanges = computeMetadataChanges(draft.baseMetadata, metadata);

  let remoteDetail: IssueDetailResult | undefined;
  const requestedProjectId = parsed.controlFields?.project_id;
  let baseProjectId = draft.baseProjectId;

  if (
    metadataChanges.tracker !== undefined ||
    metadataChanges.assignee !== undefined ||
    (requestedProjectId !== undefined && baseProjectId === undefined)
  ) {
    try {
      remoteDetail = await deps.getIssueDetail(input.ticketId);
      baseProjectId ??= remoteDetail.ticket.projectId;
    } catch (error) {
      return mapErrorToResult(error);
    }
  }

  const projectIdChanged =
    requestedProjectId !== undefined &&
    baseProjectId !== undefined &&
    requestedProjectId !== baseProjectId;
  const targetProjectId = projectIdChanged
    ? requestedProjectId
    : (baseProjectId ?? remoteDetail?.ticket.projectId);

  let metadataFields: TicketUpdateFields = {};
  try {
    metadataFields = await resolveMetadataUpdates(metadataChanges, deps, targetProjectId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid metadata.";
    return buildResult("failed", message);
  }
  const changes: TicketUpdateFields = {
    ...contentChanges,
    ...(projectIdChanged ? { projectId: requestedProjectId } : {}),
    ...metadataFields,
  };

  if (uploadResult.uploads.length > 0) {
    changes.uploads = uploadResult.uploads;
  }

  if (Object.keys(changes).length === 0 && children.length === 0) {
    try {
      remoteDetail = await deps.getIssueDetail(input.ticketId);
    } catch (error) {
      return mapErrorToResult(error);
    }

    const remoteContent = editorContentFromTicket(remoteDetail.ticket, parsed);
    updateDraftAfterSave(
      input.ticketId,
      remoteContent.subject,
      remoteContent.description,
      remoteContent.metadata,
      remoteDetail.ticket.updatedAt ?? draft.lastKnownRemoteUpdatedAt,
      input.operationScope,
      remoteDetail.ticket,
    );
    if (input.editor) {
      await applyEditorContent(
        input.editor,
        buildTicketEditorContent(remoteContent),
      );
    }
    if (remoteContent.subject !== draft.baseSubject) {
      input.onSubjectUpdated?.(input.ticketId, remoteContent.subject);
    }
    return buildResult("no_change", "No changes to save.", { uploadSummary });
  }

  markDraftStatus(input.ticketId, "Dirty", input.operationScope);

  if (draft.lastKnownRemoteUpdatedAt) {
    try {
      if (!remoteDetail) {
        remoteDetail = await deps.getIssueDetail(input.ticketId);
      }
      const remoteUpdatedAt = remoteDetail.ticket.updatedAt;
      if (remoteUpdatedAt && remoteUpdatedAt !== draft.lastKnownRemoteUpdatedAt) {
        markDraftStatus(input.ticketId, "Conflict", input.operationScope);
        return buildResult("conflict", "Remote changes detected. Refresh before saving.", {
          conflictContext: {
            ...(input.operationScope ? { connectionScope: input.operationScope } : {}),
            ticketId: input.ticketId,
            baseSubject: draft.baseSubject,
            baseDescription: draft.baseDescription,
            localSubject: subject,
            localDescription: description,
            remoteSubject: remoteDetail.ticket.subject,
            remoteDescription: remoteDetail.ticket.description ?? "",
            remoteMetadata: metadataFromTicket(remoteDetail.ticket),
            remoteUpdatedAt,
          },
        });
      }
    } catch (error) {
      const result = mapErrorToResult(error);
      if (result.status === "conflict") {
        markDraftStatus(input.ticketId, "Conflict", input.operationScope);
      }
      return result;
    }
  }

  const createdChildIds: number[] = [];
  let childCreateFields: TicketUpdateFields | undefined;
  if (uniqueChildren.length > 0) {
    if (!remoteDetail) {
      try {
        remoteDetail = await deps.getIssueDetail(input.ticketId);
      } catch (error) {
        return mapErrorToResult(error);
      }
    }
    const projectId =
      (projectIdChanged ? requestedProjectId : undefined) ??
      remoteDetail?.ticket.projectId ??
      draft.baseProjectId;
    if (!projectId) {
      return buildResult("failed", "Missing project ID for child tickets.");
    }

    try {
      childCreateFields = await resolveMetadataForCreate(metadata, deps, projectId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid metadata.";
      return buildResult("failed", message);
    }

    const childCreateResult = await createChildTickets({
      projectId,
      parentId: input.ticketId,
      subjects: uniqueChildren,
      fields: childCreateFields,
      createIssue: deps.createIssue,
      deleteIssue: deps.deleteIssue,
      description: "",
    });
    if (childCreateResult.error) {
      await Promise.allSettled(
        childCreateResult.createdChildIds.map((issueId) => deps.deleteIssue(issueId)),
      );
      return buildResult("failed", childCreateResult.error);
    }
    createdChildIds.push(...childCreateResult.createdChildIds);
  }


  try {
    if (Object.keys(changes).length > 0) {
      await deps.updateIssue({ issueId: input.ticketId, fields: changes });
    }
  } catch (error) {
    if (createdChildIds.length > 0) {
      await Promise.allSettled(
        createdChildIds.map((issueId) => deps.deleteIssue(issueId)),
      );
    }
    const result = mapErrorToResult(error);
    if (result.status === "conflict") {
      markDraftStatus(input.ticketId, "Conflict", input.operationScope);
    }
    return result;
  }

  let updatedAt = draft.lastKnownRemoteUpdatedAt;
  let syncedTicket = remoteDetail?.ticket;
  let savedContent = buildTicketEditorContent({
    subject,
    description,
    metadata: { ...metadata, children: [] },
    layout: parsed.layout,
    metadataBlock: parsed.metadataBlock,
    controlFields: parsed.controlFields,
  });

  if (Object.keys(changes).length > 0 || children.length > 0) {
    try {
      const detail = await deps.getIssueDetail(input.ticketId);
      syncedTicket = detail.ticket;
      updatedAt = detail.ticket.updatedAt ?? updatedAt;
      const rawRemoteContent = editorContentFromTicket(detail.ticket, parsed);
      const remoteContent = rawRemoteContent.controlFields
        ? {
            ...rawRemoteContent,
            controlFields: {
              ...rawRemoteContent.controlFields,
              project_id: detail.ticket.projectId,
            },
          }
        : rawRemoteContent;
      savedContent = buildTicketEditorContent(remoteContent);
      subject = remoteContent.subject;
      description = remoteContent.description;
      metadata = remoteContent.metadata;
    } catch {
      // Ignore refresh errors after successful update.
    }
  }

  const clearedMetadata: IssueMetadata = { ...metadata, children: [] };
  updateDraftAfterSave(
    input.ticketId,
    subject,
    description,
    clearedMetadata,
    updatedAt,
    input.operationScope,
    syncedTicket,
  );
  if (input.editor) {
    await applyEditorContent(input.editor, savedContent);
    if (syncedTicket?.projectId !== undefined) {
      setEditorProjectId(input.editor, syncedTicket.projectId);
    }
  }
  if (changes.subject && input.onSubjectUpdated) {
    input.onSubjectUpdated(input.ticketId, subject);
  }

  if (duplicateChildren.length > 0) {
    const duplicates = Array.from(new Set(duplicateChildren)).join(", ");
    return buildResult(
      "success",
      `Redmine updated. Skipped duplicate children: ${duplicates}`,
      { uploadSummary },
    );
  }

  return buildResult("success", "Redmine updated.", { uploadSummary });
};

export const reloadTicketEditor = async (
  input: ReloadTicketEditorInput,
): Promise<TicketSaveResult> => {
  const deps = input.deps ?? defaultReloadDeps;
  try {
    const detail = await deps.getIssueDetail(input.ticketId);
    const content = buildTicketPreviewContent(detail.ticket);
    await deps.applyEditorContent(input.editor, content);
    const metadata = metadataFromTicket(detail.ticket);
    updateDraftAfterSave(
      input.ticketId,
      detail.ticket.subject,
      detail.ticket.description ?? "",
      metadata,
      detail.ticket.updatedAt,
      input.operationScope,
      detail.ticket,
    );
    return buildResult("success", "Reloaded from Redmine.");
  } catch (error) {
    return mapErrorToResult(error);
  }
};
