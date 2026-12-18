import * as assert from "assert";
import * as vscode from "vscode";
import { TicketUpdateHandler } from "../layers/extension-host/features/sync-core";
import type { TicketUpdateIntent, UnifiedSyncOperation } from "../layers/extension-host/features/sync-core";
import { finalizeTicketUpdateLocal } from "../layers/extension-host/features/sync-core";
import { buildIssueUpdatePayload } from "../layers/extension-host/features/redmine-api";
import { clearOfflineSyncQueueAsync, getOfflineSyncQueue } from "../layers/extension-host/features/sync-core";
import { clearTicketDrafts, getTicketDraft, initializeTicketDraft } from "../layers/extension-host/features/sync-core";
import { buildTicketEditorContent } from "../layers/extension-host/features/sync-core";
import {
  clearRegistry,
  getProjectIdForEditor,
  getProjectIdForUri,
  registerNewTicketDraft,
  registerTicketEditor,
} from "../layers/extension-host/features/sync-core";
import { detectTicketChanges } from "../layers/extension-host/features/sync-core";
import { queueNewTicketDraft } from "../layers/extension-host/features/sync-core";
import { syncTicketDraft } from "../layers/extension-host/features/sync-core";
import { createMutableEditorStub } from "./helpers/editorStubs";
import { buildIssueMetadataFixture } from "./helpers/ticketMetadataFixtures";

suite("Ticket project move sync", () => {
  const scope = "test-scope-project-move";

  teardown(async () => {
    clearRegistry();
    clearTicketDrafts(scope);
    await clearOfflineSyncQueueAsync(scope);
  });

  test("AC8: buildIssueUpdatePayload includes project_id only when projectId is specified", () => {
    assert.deepStrictEqual(buildIssueUpdatePayload({ projectId: 2, subject: "Moved" }), {
      issue: {
        subject: "Moved",
        project_id: 2,
      },
    });
    assert.deepStrictEqual(buildIssueUpdatePayload({ subject: "Unmoved" }), {
      issue: {
        subject: "Unmoved",
      },
    });
  });

  test("AC3 & AC8: detectTicketChanges detects project_id change as a standalone modification", () => {
    const metadata = buildIssueMetadataFixture({ children: [] });
    const draft = initializeTicketDraft(501, "Title", "Body", metadata, undefined, scope, 1);

    const unchanged = detectTicketChanges(draft, {
      subject: "Title",
      description: "Body",
      metadata,
      controlFields: { mode: "ticket-update", project_id: 1, issue_id: 501 },
    });
    assert.strictEqual(unchanged.projectIdChanged, false);
    assert.strictEqual(unchanged.hasChanges, false);

    const moved = detectTicketChanges(draft, {
      subject: "Title",
      description: "Body",
      metadata,
      controlFields: { mode: "ticket-update", project_id: 2, issue_id: 501 },
    });
    assert.strictEqual(moved.projectIdChanged, true);
    assert.strictEqual(moved.hasChanges, true);
  });

  test("AC3: TicketUpdateHandler sends project_id, validates tracker against target project, and reconciles local state", async () => {
    const handler = new TicketUpdateHandler();
    const baseMetadata = buildIssueMetadataFixture({ tracker: "Bug", children: [] });
    const nextMetadata = buildIssueMetadataFixture({ tracker: "Feature", children: [] });
    initializeTicketDraft(502, "Move me", "Body", baseMetadata, "2026-12-01T00:00:00Z", scope, 1);

    let capturedUpdate: { issueId: number; fields: Record<string, unknown> } | undefined;
    const requestedTrackerProjects: number[] = [];
    let rewrittenProjectId: number | undefined;

    const intent: TicketUpdateIntent = {
      ticketId: 502,
      baseSubject: "Move me",
      baseDescription: "Body",
      baseMetadata,
      baseProjectId: 1,
      subject: "Move me",
      description: "Body",
      metadata: nextMetadata,
      controlFields: { mode: "ticket-update", project_id: 2, issue_id: 502 },
      documentUri: "file:///tmp/redmine-client-ticket-502.md",
      lastKnownRemoteUpdatedAt: "2026-12-01T00:00:00Z",
    };

    const op: UnifiedSyncOperation<TicketUpdateIntent> = {
      operationId: `${scope}:ticket:502`,
      kind: "ticket_update",
      key: { kind: "ticket", ticketId: 502 },
      connectionScope: scope,
      phase: "queued",
      revision: 1,
      intentRevision: 1,
      version: 1,
      persistenceVersion: 1,
      ticketId: 502,
      projectId: 1,
      documentUri: "file:///tmp/redmine-client-ticket-502.md",
      intent,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const movedRemoteTicket = {
      id: 502,
      subject: "Move me",
      description: "Body",
      projectId: 2,
      projectName: "Beta",
      statusId: 2,
      statusName: "In Progress",
      priorityId: 2,
      priorityName: "Normal",
      trackerId: 9,
      trackerName: "Feature",
      dueDate: "2025-12-31",
      updatedAt: "2026-12-02T00:00:00Z",
    };

    const ticketUpdateDeps = {
      listIssueStatuses: async () => [{ id: 2, name: "In Progress" }],
      listTrackers: async () => [{ id: 1, name: "Bug" }],
      getProjectTrackers: async (projectId: number) => {
        requestedTrackerProjects.push(projectId);
        return projectId === 2 ? [{ id: 9, name: "Feature" }] : [{ id: 1, name: "Bug" }];
      },
      listIssuePriorities: async () => [{ id: 2, name: "Normal" }],
      getIssueDetail: async () => ({
        ticket: {
          ...movedRemoteTicket,
          projectId: 1,
          trackerId: 1,
          trackerName: "Bug",
          updatedAt: "2026-12-01T00:00:00Z",
        },
        comments: [],
      }),
      updateIssue: async (input: { issueId: number; fields: Record<string, unknown> }) => {
        capturedUpdate = input;
      },
    };

    const prep = await handler.prepare(op, { connectionScope: scope }, { ticketUpdate: ticketUpdateDeps as never });
    assert.strictEqual(prep.ok, true);
    if (!prep.ok) {
      return;
    }

    assert.deepStrictEqual(requestedTrackerProjects, [2]);
    assert.strictEqual(prep.prepared.projectId, 2);

    const writeResult = await handler.executeRemoteWrite(
      op,
      prep.prepared,
      { connectionScope: scope },
      { ticketUpdate: ticketUpdateDeps as never },
    );
    assert.strictEqual(writeResult.ok, true);
    assert.deepStrictEqual(capturedUpdate, {
      issueId: 502,
      fields: {
        projectId: 2,
        trackerId: 9,
      },
    });

    const finalizeResult = await finalizeTicketUpdateLocal(
      op,
      { ticket: movedRemoteTicket, comments: [] },
      { connectionScope: scope },
      {
        documents: {
          rewriteTicket: async (input) => {
            rewrittenProjectId = input.projectId;
            return { kind: "applied" };
          },
          rewriteNewTicket: async () => ({ kind: "applied" }),
          findOpenDocument: () => undefined,
        },
      },
    );
    assert.deepStrictEqual(finalizeResult, { ok: true });
    assert.strictEqual(rewrittenProjectId, 2);
    assert.strictEqual(getTicketDraft(502, scope)?.baseProjectId, 2);
  });

  test("finalizeTicketUpdateLocal updates registered editor projectId and ignores unregistered tickets", async () => {
    const uri = vscode.Uri.parse("file:///tmp/redmine-client-ticket-504.md");
    const editor = createMutableEditorStub(uri, "# Subject");
    registerTicketEditor(504, editor, "primary", "ticket", 1, scope);
    assert.strictEqual(getProjectIdForEditor(editor), 1);

    const baseMetadata = buildIssueMetadataFixture({ children: [] });
    const baseIntent: TicketUpdateIntent = {
      ticketId: 504,
      baseSubject: "Subject",
      baseDescription: "Body",
      baseMetadata,
      baseProjectId: 1,
      subject: "Subject",
      description: "Body",
      metadata: baseMetadata,
      controlFields: { mode: "ticket-update", project_id: 2, issue_id: 504 },
      documentUri: uri.toString(),
    };

    const op: UnifiedSyncOperation<TicketUpdateIntent> = {
      operationId: `${scope}:ticket:504`,
      kind: "ticket_update",
      key: { kind: "ticket", ticketId: 504 },
      connectionScope: scope,
      phase: "local_finalize_pending",
      revision: 1,
      intentRevision: 1,
      version: 1,
      persistenceVersion: 1,
      ticketId: 504,
      projectId: 1,
      documentUri: uri.toString(),
      intent: baseIntent,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const movedRemoteTicket = {
      id: 504,
      subject: "Subject",
      description: "Body",
      projectId: 2,
      statusId: 2,
      statusName: "In Progress",
      priorityId: 2,
      priorityName: "Normal",
      trackerId: 1,
      trackerName: "Task",
      dueDate: "2025-12-31",
      updatedAt: "2026-12-03T00:00:00Z",
    };

    const res = await finalizeTicketUpdateLocal(
      op,
      { ticket: movedRemoteTicket, comments: [] },
      { connectionScope: scope },
      {
        documents: {
          rewriteTicket: async () => ({ kind: "applied" }),
          rewriteNewTicket: async () => ({ kind: "applied" }),
          findOpenDocument: () => undefined,
        },
      },
    );
    assert.deepStrictEqual(res, { ok: true });
    assert.strictEqual(getProjectIdForEditor(editor), 2);
    assert.strictEqual(getProjectIdForUri(uri), 2);

    const unregisteredOp: UnifiedSyncOperation<TicketUpdateIntent> = {
      ...op,
      ticketId: 999,
      key: { kind: "ticket", ticketId: 999 },
      operationId: `${scope}:ticket:999`,
      documentUri: undefined,
      intent: { ...baseIntent, ticketId: 999, documentUri: undefined },
    };
    const unregisteredRes = await finalizeTicketUpdateLocal(
      unregisteredOp,
      { ticket: { ...movedRemoteTicket, id: 999 }, comments: [] },
      { connectionScope: scope },
      { skipDocumentRewrite: true },
    );
    assert.deepStrictEqual(unregisteredRes, { ok: true });
  });

  test("syncTicketDraft updates registered editor projectId after direct move sync", async () => {
    const metadata = buildIssueMetadataFixture({ children: [] });
    initializeTicketDraft(503, "Direct move", "Body", metadata, "2026-12-01T00:00:00Z", scope, 1);

    const uri = vscode.Uri.parse("file:///tmp/redmine-client-ticket-503.md");
    const content = buildTicketEditorContent({
      subject: "Direct move",
      description: "Body",
      metadata,
      controlFields: { mode: "ticket-update", project_id: 2, issue_id: 503 },
    });
    const editor = createMutableEditorStub(uri, content);
    registerTicketEditor(503, editor, "primary", "ticket", 1, scope);

    let detailCallCount = 0;
    let updatedPayload: { issueId: number; fields: Record<string, unknown> } | undefined;

    const result = await syncTicketDraft({
      operationScope: scope,
      ticketId: 503,
      content,
      editor,
      deps: {
        getIssueDetail: async () => {
          detailCallCount += 1;
          const isPostUpdate = detailCallCount > 1;
          return {
            ticket: {
              id: 503,
              subject: "Direct move",
              description: "Body",
              projectId: isPostUpdate ? 2 : 1,
              statusId: 2,
              statusName: "In Progress",
              priorityId: 2,
              priorityName: "Normal",
              trackerId: 1,
              trackerName: "Task",
              dueDate: "2025-12-31",
              updatedAt: isPostUpdate ? "2026-12-02T00:00:00Z" : "2026-12-01T00:00:00Z",
            },
            comments: [],
          };
        },
        updateIssue: async (input) => {
          updatedPayload = input as { issueId: number; fields: Record<string, unknown> };
        },
      },
    });

    assert.strictEqual(result.status, "success");
    assert.deepStrictEqual(updatedPayload, { issueId: 503, fields: { projectId: 2 } });
    assert.strictEqual(getProjectIdForEditor(editor), 2);
    assert.strictEqual(getTicketDraft(503, scope)?.baseProjectId, 2);
  });

  test("queueNewTicketDraft queues frontmatter project_id and rejects invalid drafts", async () => {
    const validUri = vscode.Uri.parse("file:///tmp/redmine-client-new-ticket-valid.md");
    const validContent = buildTicketEditorContent({
      subject: "Queued new ticket",
      description: "Body",
      metadata: buildIssueMetadataFixture({ children: [] }),
      controlFields: { mode: "new-ticket", project_id: 2, issue_id: null },
    });
    const validEditor = createMutableEditorStub(validUri, validContent);
    registerNewTicketDraft(validEditor, scope);

    const queuedResult = await queueNewTicketDraft({ editor: validEditor, operationScope: scope });
    assert.strictEqual(queuedResult.status, "queued");
    const queuedEntries = getOfflineSyncQueue(scope).newTickets;
    assert.strictEqual(queuedEntries.length, 1);
    assert.strictEqual(queuedEntries[0].projectId, 2);

    const blankSubjectUri = vscode.Uri.parse("file:///tmp/redmine-client-new-ticket-blank.md");
    const blankContent = buildTicketEditorContent({
      subject: "   ",
      description: "Body",
      metadata: buildIssueMetadataFixture({ children: [] }),
      controlFields: { mode: "new-ticket", project_id: 2, issue_id: null },
    });
    const blankEditor = createMutableEditorStub(blankSubjectUri, blankContent);
    registerNewTicketDraft(blankEditor, scope);

    const failedResult = await queueNewTicketDraft({ editor: blankEditor, operationScope: scope });
    assert.deepStrictEqual(failedResult, {
      status: "failed",
      message: "Ticket subject is required.",
    });
    assert.strictEqual(getOfflineSyncQueue(scope).newTickets.length, 1);
  });
});
