import {
  createSyncCoordinator,
  SyncCoordinator,
  type SyncAllStopReason,
} from "./ticketSync/syncCoordinator";
import type { SyncOperationRepository } from "./ticketSync/syncRepository";
import {
  createTicketSyncService,
  type TicketSyncService,
} from "./ticketSync/ticketSyncService";
import type { DocumentPort, UploadSpoolStore, SyncContext } from "./ticketSync/ports";
import type { TicketSyncOutcome, TicketSyncQueueKey } from "./ticketSync/ticketSyncOutcome";
import type { CommentSaveDependencies } from "../views/commentSaveSync";
import type { CommentConflictContext } from "../views/commentSaveTypes";
import type { TicketCreateDependencies, TicketSaveDependencies } from "../views/ticketSync/types";
import type { RewriteDocumentDeps } from "../views/editorDocumentRewrite";
import type { IssueCreateInput, IssueDetailResult, IssueUpdateInput } from "../../../redmine-api";
import type { UploadResult } from "../../../redmine-api";
import type { Comment, Ticket, UploadToken } from "../../../../../../contracts/redmineTypes";
import type { SyncOutcome } from "./ticketSync/syncOperationTypes";
import { EffectResolution, TicketCreateHandler, TicketUpdateHandler } from "./ticketSync/operationHandlers";
import { getAttemptGeneration, type DurableSyncEffectState, type RecoveryItem } from "./syncEffects";

export type SyncEngineKey =
  | TicketSyncQueueKey
  | { kind: "comment"; ticketId: number; commentId?: number; documentUri?: string; operationId?: string };

export type CommentSyncOutcome =
  | { kind: "completed"; ticketId: number; commentId?: number }
  | { kind: "no_change"; ticketId: number; commentId?: number }
  | {
      kind: "conflict";
      ticketId: number;
      commentId?: number;
      message: string;
      commentConflictContext?: CommentConflictContext;
    }
  | { kind: "failed_before_commit"; ticketId: number; error: Error };

export type SyncEngineOutcome = TicketSyncOutcome | CommentSyncOutcome | SyncOutcome;

export interface SyncAllEngineOptions {
  shouldContinue?: () => boolean;
}

export type SyncAllEngineOutcome = {
  plan: SyncEngineKey[];
  results: Array<{ key: SyncEngineKey; outcome: SyncEngineOutcome }>;
  remaining: SyncEngineKey[];
  cancelled: boolean;
  stopReason: SyncAllStopReason;
};

export type TicketServiceLike = Pick<
  TicketSyncService,
  "syncQueueItem" | "syncAll" | "resolveCommitUnknown"
>;

export type RawTicketSyncDeps = {
  getIssueDetail?: (issueId: number, includeChildren?: boolean) => Promise<unknown>;
  updateIssue?: (input: IssueUpdateInput) => Promise<unknown>;
  createIssue?: (input: IssueCreateInput) => Promise<number | { id?: number } | undefined>;
  uploadFile?: (filePath: string) => Promise<UploadResult | UploadToken>;
  deleteIssue?: TicketCreateDependencies["deleteIssue"];
  listIssueStatuses?: TicketCreateDependencies["listIssueStatuses"];
  listTrackers?: TicketCreateDependencies["listTrackers"];
  listIssuePriorities?: TicketCreateDependencies["listIssuePriorities"];
  searchUsers?: TicketCreateDependencies["searchUsers"];
  getProjectTrackers?: TicketCreateDependencies["getProjectTrackers"];
  listProjectMembers?: TicketCreateDependencies["listProjectMembers"];
  rewrite?: Partial<DocumentPort> | RewriteDocumentDeps;
  [key: string]: unknown;
};

type AdaptedTicketSyncDeps = Partial<TicketCreateDependencies> &
  Partial<TicketSaveDependencies> &
  Record<string, unknown>;

const isTicketServiceLike = (
  tickets: SyncEngineDependencies["tickets"],
): tickets is TicketServiceLike =>
  Boolean(tickets && "syncQueueItem" in tickets && typeof tickets.syncQueueItem === "function");

const isPartialDocumentPort = (value: unknown): value is Partial<DocumentPort> =>
  typeof value === "object" &&
  value !== null &&
  ("rewriteNewTicket" in value || "rewriteTicket" in value || "findOpenDocument" in value);

const normalizeDocumentPort = (docs?: Partial<DocumentPort>): DocumentPort | undefined => {
  if (!docs) {
    return undefined;
  }
  return {
    rewriteNewTicket: docs.rewriteNewTicket ?? (async () => ({ kind: "not_available" })),
    rewriteTicket: docs.rewriteTicket,
    findOpenDocument: docs.findOpenDocument ?? (() => undefined),
  };
};

const isMockIssueDetail = (
  value: unknown,
): value is { ticket: Partial<Ticket> & { id: number }; comments?: Comment[]; childIssueIds?: number[] } =>
  typeof value === "object" &&
  value !== null &&
  "ticket" in value &&
  typeof (value as { ticket?: unknown }).ticket === "object" &&
  (value as { ticket?: unknown }).ticket !== null;

const normalizeTicketSyncDeps = (raw: RawTicketSyncDeps): AdaptedTicketSyncDeps => {
  const {
    getIssueDetail: rawGetIssueDetail,
    updateIssue: rawUpdateIssue,
    createIssue: rawCreateIssue,
    uploadFile: rawUploadFile,
    ...rest
  } = raw;

  const adapted: AdaptedTicketSyncDeps = { ...rest };

  if (rawGetIssueDetail) {
    adapted.getIssueDetail = async (issueId: number, includeChildren?: boolean): Promise<IssueDetailResult> => {
      const result = await rawGetIssueDetail(issueId, includeChildren);
      if (isMockIssueDetail(result)) {
        return {
          ...result,
          ticket: { subject: "", projectId: 0, ...result.ticket },
          comments: result.comments ?? [],
        };
      }
      return result as IssueDetailResult;
    };
  }

  if (rawUpdateIssue) {
    adapted.updateIssue = async (input: IssueUpdateInput): Promise<void> => {
      await rawUpdateIssue(input);
    };
  }

  if (rawCreateIssue) {
    adapted.createIssue = async (input: IssueCreateInput): Promise<number | undefined> => {
      const result = await rawCreateIssue(input);
      if (typeof result === "number" || result === undefined) {
        return result;
      }
      return result.id;
    };
  }

  if (rawUploadFile) {
    adapted.uploadFile = async (filePath: string): Promise<UploadResult> => {
      const result = await rawUploadFile(filePath);
      if ("contentType" in result) {
        return result;
      }
      return {
        token: result.token,
        filename: result.filename,
        contentType: result.content_type,
      };
    };
  }

  return adapted;
};

export interface SyncEngineDependencies {
  tickets?: TicketServiceLike | RawTicketSyncDeps;
  comments?: Partial<CommentSaveDependencies>;
  coordinator?: SyncCoordinator;
  uploadSpoolStore?: UploadSpoolStore;
  documents?: Partial<DocumentPort>;
}

export class SyncEngine {
  private readonly coordinator: SyncCoordinator;
  private readonly uploadSpoolStore?: UploadSpoolStore;
  private readonly tickets: TicketServiceLike;
  private readonly ticketEditorService: Pick<TicketSyncService, "syncEditor">;
  private readonly explicitTickets?: TicketServiceLike;
  private readonly comments: Partial<CommentSaveDependencies>;
  private readonly rawTicketDeps?: AdaptedTicketSyncDeps;
  private readonly documents?: DocumentPort;

  public constructor(deps: SyncEngineDependencies = {}) {
    this.uploadSpoolStore = deps.uploadSpoolStore;
    const rawTickets = deps.tickets;
    const isServiceLike = isTicketServiceLike(rawTickets);
    const rewriteCandidate = !isServiceLike ? rawTickets?.rewrite : undefined;
    this.documents = normalizeDocumentPort(
      deps.documents ?? (isPartialDocumentPort(rewriteCandidate) ? rewriteCandidate : undefined),
    );

    if (rawTickets && !isServiceLike) {
      const adaptedTickets = normalizeTicketSyncDeps(rawTickets);
      this.rawTicketDeps = adaptedTickets;
      this.coordinator = deps.coordinator ?? createSyncCoordinator({
        handlers: {
          ticketCreate: new TicketCreateHandler(),
          ticketUpdate: new TicketUpdateHandler(),
        },
      });
      const ticketService = createTicketSyncService({
        create: adaptedTickets,
        update: adaptedTickets,
        coordinator: this.coordinator,
        uploadSpoolStore: this.uploadSpoolStore,
      });
      this.tickets = ticketService;
      this.ticketEditorService = ticketService;
    } else {
      this.coordinator = deps.coordinator ?? createSyncCoordinator();
      this.explicitTickets = isServiceLike ? rawTickets : undefined;
      const ticketService = createTicketSyncService({ coordinator: this.coordinator, uploadSpoolStore: this.uploadSpoolStore });
      this.tickets = this.explicitTickets ?? ticketService;
      this.ticketEditorService = ticketService;
    }
    this.comments = deps.comments ?? {};
  }

  public ticketService(): Pick<TicketSyncService, "syncQueueItem" | "syncAll" | "resolveCommitUnknown"> {
    return this.tickets;
  }

  public syncTicketEditor(
    input: Parameters<TicketSyncService["syncEditor"]>[0],
  ): ReturnType<TicketSyncService["syncEditor"]> {
    return this.ticketEditorService.syncEditor(input);
  }

  public getRepository(): SyncOperationRepository {
    return this.coordinator.getRepository();
  }

  private currentRecoveryIdentity(key: SyncEngineKey, context: SyncContext): {
    operationId: string;
    operationRevision: number;
    attemptGeneration: number;
  } {
    const operation = this.coordinator.getRepository().getOperation(key, context.connectionScope);
    return {
      operationId: operation?.operationId ?? "",
      operationRevision: operation?.intentRevision ?? operation?.revision ?? 1,
      attemptGeneration: getAttemptGeneration(operation),
    };
  }

  public async resolveCommentCommitUnknown(input: {
    key: Extract<SyncEngineKey, { kind: "comment" }>;
    context: SyncContext;
    operationId?: string;
    operationRevision?: number;
    attemptGeneration?: number;
    resolution?: { kind: "reconcile_remote" } | { kind: "link_remote_comment"; commentId: number } | { kind: "retry_remote_write" };
  }): Promise<SyncEngineOutcome> {
    const identity = this.currentRecoveryIdentity(input.key, input.context);
    return this.coordinator.resolveCommitUnknown({
      key: input.key,
      operationId: input.operationId ?? identity.operationId,
      operationRevision: input.operationRevision ?? identity.operationRevision,
      context: input.context,
      attemptGeneration: input.attemptGeneration ?? identity.attemptGeneration,
      resolution: input.resolution,
      deps: {
        uploadSpoolStore: this.uploadSpoolStore,
        comment: this.comments,
      },
    });
  }

  public async resolveTicketCommitUnknown(input: {
    key: Extract<SyncEngineKey, { kind: "ticket" | "newTicket" }>;
    context: SyncContext;
    attemptGeneration?: number;
    resolution?:
      | { kind: "reconcile_remote" }
      | { kind: "link_remote_ticket"; ticketId: number }
      | { kind: "link_created_ticket"; ticketId: number }
      | { kind: "assume_update_committed" }
      | { kind: "retry_remote_write" }
      | { kind: "reconcile_compensation" };
  }): Promise<SyncEngineOutcome> {
    const identity = this.currentRecoveryIdentity(input.key, input.context);
    return this.coordinator.resolveCommitUnknown({
      key: input.key,
      operationId: identity.operationId,
      operationRevision: identity.operationRevision,
      context: input.context,
      attemptGeneration: input.attemptGeneration ?? identity.attemptGeneration,
      resolution: input.resolution,
      deps: {
        uploadSpoolStore: this.uploadSpoolStore,
        ticketCreate: this.rawTicketDeps,
        ticketUpdate: this.rawTicketDeps,
        comment: this.comments,
        documents: this.documents,
      },
    });
  }

  public async resolveEffect(input: {
    key: SyncEngineKey;
    operationId: string;
    operationRevision: number;
    /** Core recovery callbacks must provide the Attempt generation explicitly. */
    attemptGeneration?: number;
    effectId: string;
    expectedEffectState: DurableSyncEffectState;
    context: SyncContext;
    resolution: EffectResolution;
  }): Promise<SyncEngineOutcome> {
    const attemptGeneration = input.attemptGeneration;
    if (typeof attemptGeneration !== "number" || !Number.isInteger(attemptGeneration) || attemptGeneration <= 0) {
      return {
        kind: "failed_before_commit",
        error: new Error("Recovery attemptGeneration is required and must be a positive integer."),
      };
    }
    return this.coordinator.resolveEffect({
      key: input.key,
      operationId: input.operationId,
      operationRevision: input.operationRevision,
      attemptGeneration,
      effectId: input.effectId,
      expectedEffectState: input.expectedEffectState,
      context: input.context,
      resolution: input.resolution,
      deps: {
        uploadSpoolStore: this.uploadSpoolStore,
        ticketCreate: this.rawTicketDeps,
        ticketUpdate: this.rawTicketDeps,
        comment: this.comments,
        documents: this.documents,
      },
    });
  }

  public async resolveLocalFinalize(input: {
    key: SyncEngineKey;
    operationId: string;
    operationRevision: number;
    attemptGeneration?: number;
    context: SyncContext;
  }): Promise<SyncEngineOutcome> {
    const attemptGeneration = input.attemptGeneration;
    if (typeof attemptGeneration !== "number" || !Number.isInteger(attemptGeneration) || attemptGeneration <= 0) {
      return {
        kind: "failed_before_commit",
        error: new Error("Recovery attemptGeneration is required and must be a positive integer."),
      };
    }
    return this.coordinator.resolveLocalFinalize({
      key: input.key,
      operationId: input.operationId,
      operationRevision: input.operationRevision,
      attemptGeneration,
      context: input.context,
      deps: {
        uploadSpoolStore: this.uploadSpoolStore,
        ticketCreate: this.rawTicketDeps,
        ticketUpdate: this.rawTicketDeps,
        comment: this.comments,
        documents: this.documents,
      },
    });
  }

  public async syncOne(
    key: SyncEngineKey,
    context: SyncContext,
  ): Promise<SyncEngineOutcome> {
    if (key.kind === "newTicket" && !this.rawTicketDeps && !this.documents) {
      return this.tickets.syncQueueItem(key, context);
    }
    if (this.explicitTickets && (key.kind === "ticket" || key.kind === "newTicket")) {
      return this.explicitTickets.syncQueueItem(key, context);
    }
    return this.coordinator.sync(key, context, {
      deps: {
        uploadSpoolStore: this.uploadSpoolStore,
        ticketCreate: this.rawTicketDeps,
        ticketUpdate: this.rawTicketDeps,
        comment: this.comments,
        documents: this.documents,
      },
    });
  }

  public getRecoveryItems(key: SyncEngineKey, context: SyncContext): RecoveryItem[] {
    return this.coordinator.getRecoveryItems(key, context);
  }

  public async syncAll(context: SyncContext, options?: SyncAllEngineOptions): Promise<SyncAllEngineOutcome> {
    const outcome = await this.coordinator.syncAll(context, {
      shouldContinue: options?.shouldContinue,
      deps: {
        uploadSpoolStore: this.uploadSpoolStore,
        comment: this.comments,
        ticketCreate: this.rawTicketDeps,
        ticketUpdate: this.rawTicketDeps,
      },
    });
    return {
      plan: outcome.plan,
      results: outcome.results,
      remaining: outcome.remaining,
      cancelled: outcome.cancelled,
      stopReason: outcome.stopReason,
    };
  }
}

export const createSyncEngine = (deps: SyncEngineDependencies = {}): SyncEngine =>
  new SyncEngine(deps);
