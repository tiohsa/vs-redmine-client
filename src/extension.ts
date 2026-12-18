import * as vscode from "vscode";
import { refreshOfflineSyncContext } from "./layers/extension-host/features/workspace-commands";
import { initializeApiKeyStore } from "./layers/extension-host/features/connection";
import {
  getBaseUrl,
  getIgnoreSSLErrors,
  getTicketListFollowActiveEditor,
} from "./layers/extension-host/features/connection";
import { showWarning } from "./layers/extension-host/features/shared-utils";
import { logOperation } from "./layers/extension-host/features/shared-utils";
import { initializeDraftStore } from "./layers/extension-host/features/sync-core";
import { createGlobalStateDraftStorage } from "./layers/extension-host/features/sync-core";
import { initializeNewTicketDraftStore } from "./layers/extension-host/features/ticket-workspace";
import { initializeOfflineSyncStore, switchOfflineSyncStore } from "./layers/extension-host/features/sync-core";
import { observeUploadSpoolCleanup } from "./layers/extension-host/features/sync-core";
import { DurableUploadSpoolStore, resolveUploadSpoolOwner, setDefaultUploadSpoolStore } from "./layers/extension-host/features/sync-core";
import { initializeTicketListSettingsStore } from "./layers/extension-host/features/ticket-workspace";
import { refreshEditorConnectionScopes } from "./layers/extension-host/features/sync-core";
import { registerConflictDiffProvider } from "./layers/extension-host/features/sync-core";
import { registerViews } from "./layers/extension-host/entry-points/viewRegistry";
import { createNotificationController } from "./layers/extension-host/features/sync-core";
import { createSyncController } from "./layers/extension-host/features/sync-core";
import { createSyncEngine } from "./layers/extension-host/features/sync-core";
import {
  buildRegisterEditorDocument,
  buildUpdateTicketStatus,
  refreshTicketEditorContexts,
  registerEditorEvents,
  resolveActiveCommentForEditor,
  resolveActiveTicketForEditor,
} from "./layers/extension-host/features/sync-core";
import { registerCommands } from "./layers/extension-host/entry-points/commandRegistry";
import { getConnectionScope } from "./layers/extension-host/features/connection";
import { TicketCodeLensProvider } from "./layers/extension-host/features/sync-core";

import { registerReferenceExample } from "./layers/extension-host/entry-points/referenceExample";
import { buildDashboardHtml } from "./layers/webview/features/dashboard-ui";

export async function activate(context: vscode.ExtensionContext) {
  registerReferenceExample(context);
  // ── ストア初期化 ─────────────────────────────────────────────────────────
  let activeBaseUrl = getConnectionScope(getBaseUrl());
  initializeDraftStore(
    createGlobalStateDraftStorage(context.globalState, activeBaseUrl),
    activeBaseUrl,
  );
  initializeNewTicketDraftStore(context.globalState);
  initializeOfflineSyncStore(context.workspaceState, activeBaseUrl);
  const spoolOwner = await resolveUploadSpoolOwner(context.workspaceState, context.storageUri?.toString());
  const uploadSpoolStore = new DurableUploadSpoolStore(context.globalStorageUri.fsPath, spoolOwner);
  setDefaultUploadSpoolStore(uploadSpoolStore);
  const spoolCleanup = observeUploadSpoolCleanup({ store: uploadSpoolStore, storage: context.workspaceState });
  context.subscriptions.push(spoolCleanup);
  void spoolCleanup.cleanup();
  initializeTicketListSettingsStore(context.workspaceState);
  await initializeApiKeyStore(context.secrets, context.subscriptions);
  registerConflictDiffProvider(context);
  const ticketCodeLensProvider = new TicketCodeLensProvider();
  context.subscriptions.push(
    ticketCodeLensProvider,
    vscode.languages.registerCodeLensProvider(
      { language: "markdown" },
      ticketCodeLensProvider,
    ),
  );

  if (getIgnoreSSLErrors()) {
    showWarning(vscode.l10n.t("ignoreSSLErrors is enabled. Do not use in production."));
  }

  // ── 同期エンジン / ビュー登録 ────────────────────────────────────────────
  const syncEngine = createSyncEngine({ uploadSpoolStore });
  const views = registerViews(context, { syncEngine, buildHtml: buildDashboardHtml });

  // ── 通知コントローラー ───────────────────────────────────────────────────
  const notifications = createNotificationController({
    unsyncedPresentation: views.unsyncedPresentation,
  });

  // ── エディタドキュメント登録関数 ─────────────────────────────────────────
  const registerEditorDocument = buildRegisterEditorDocument();

  // ── 同期コントローラー ───────────────────────────────────────────────────
  const sync = createSyncController({
    ticketsPresentation: views.ticketsPresentation,
    commentsPresentation: views.commentsPresentation,
    unsyncedPresentation: views.unsyncedPresentation,
    notifications,
    registerEditorDocument,
    syncEngine,
  });

  // ── ステータスバー ───────────────────────────────────────────────────────
  const statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    100,
  );
  statusBarItem.name = "Redmine Ticket";
  context.subscriptions.push(statusBarItem);
  const updateTicketStatus = buildUpdateTicketStatus(statusBarItem);

  // ── エディタイベント登録 ─────────────────────────────────────────────────
  registerEditorEvents(context, {
    registerEditorDocument,
    updateTicketStatus,
    notifyTicketChanged: () => views.ticketsPresentation.notifyChange(),
    sync,
    onActiveTicketChanged: (ticketId, connectionScope) => {
      void views.dashboardProvider.selectTicketForEditor(ticketId, connectionScope);
    },
    onActiveCommentChanged: (target, connectionScope) => {
      void views.dashboardProvider.selectCommentForEditor(target, connectionScope);
    },
  });

  // ── コマンド登録 ─────────────────────────────────────────────────────────
  registerCommands(context, {
    ticketsPresentation: views.ticketsPresentation,
    commentsPresentation: views.commentsPresentation,
    unsyncedPresentation: views.unsyncedPresentation,
    settingsPresentation: views.settingsPresentation,
    dashboardProvider: views.dashboardProvider,
    sync,
    syncEngine,
  });

  // ── オフライン同期モード ─────────────────────────────────────────────────
  void refreshOfflineSyncContext();
  let pendingConnectionReset: Promise<void> = Promise.resolve();
  const waitForPendingConnectionReset = async (): Promise<void> => {
    let current = pendingConnectionReset;
    await current;
    while (current !== pendingConnectionReset) {
      current = pendingConnectionReset;
      await current;
    }
  };
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("redmine-client.baseUrl")) {
        const nextBaseUrl = getConnectionScope(getBaseUrl());
        if (nextBaseUrl !== activeBaseUrl) {
          activeBaseUrl = nextBaseUrl;
          switchOfflineSyncStore(nextBaseUrl);
          refreshEditorConnectionScopes(nextBaseUrl);
          initializeDraftStore(
            createGlobalStateDraftStorage(context.globalState, nextBaseUrl),
            nextBaseUrl,
          );
          const resetOperation = views.dashboardProvider.resetForConnectionChange().catch((err: unknown) => {
            logOperation({
              operation_type: "connection.reset.failed",
              request_time: new Date().toISOString(),
              message: err instanceof Error ? err.message : String(err),
            });
          });
          pendingConnectionReset = pendingConnectionReset.then(() => resetOperation);
        }
      }
      const affectsDashboardSettings =
        event.affectsConfiguration("redmine-client.baseUrl") ||
        event.affectsConfiguration("redmine-client.defaultProjectId") ||
        event.affectsConfiguration("redmine-client.requestTimeoutMs") ||
        event.affectsConfiguration("redmine-client.ignoreSSLErrors") ||
        event.affectsConfiguration("redmine-client.includeChildProjects") ||
        event.affectsConfiguration("redmine-client.ticketListLimit") ||
        event.affectsConfiguration("redmine-client.editorStorageDirectory") ||
        event.affectsConfiguration("redmine-client.ticketList.showStatus") ||
        event.affectsConfiguration("redmine-client.ticketList.showDueDate") ||
        event.affectsConfiguration("redmine-client.ticketList.showTracker") ||
        event.affectsConfiguration("redmine-client.ticketList.showPriority") ||
        event.affectsConfiguration("redmine-client.ticketList.showAssignee") ||
        event.affectsConfiguration("redmine-client.ticketList.followActiveEditor");
      if (affectsDashboardSettings) {
        views.dashboardProvider.refreshSettings();
      }
      if (
        event.affectsConfiguration("redmine-client.ticketList.followActiveEditor") &&
        getTicketListFollowActiveEditor()
      ) {
        const activeComment = resolveActiveCommentForEditor(vscode.window.activeTextEditor);
        if (activeComment) {
          void views.dashboardProvider.selectCommentForEditor(
            {
              ticketId: activeComment.ticketId,
              commentId: activeComment.commentId,
              documentUri: activeComment.documentUri,
            },
            activeComment.connectionScope,
          );
        } else {
          const activeTicket = resolveActiveTicketForEditor(vscode.window.activeTextEditor);
          if (activeTicket) {
            void views.dashboardProvider.selectTicketForEditor(
              activeTicket.ticketId,
              activeTicket.connectionScope,
            );
          }
        }
      }
      if (
        event.affectsConfiguration("redmine-client.defaultProjectId") ||
        event.affectsConfiguration("redmine-client.includeChildProjects") ||
        event.affectsConfiguration("redmine-client.ticketListLimit")
      ) {
        views.dashboardProvider.refreshTickets();
      }
      if (
        event.affectsConfiguration("redmine-client.ticketList.showStatus") ||
        event.affectsConfiguration("redmine-client.ticketList.showDueDate") ||
        event.affectsConfiguration("redmine-client.ticketList.showTracker") ||
        event.affectsConfiguration("redmine-client.ticketList.showPriority") ||
        event.affectsConfiguration("redmine-client.ticketList.showAssignee")
      ) {
        views.ticketsPresentation.notifyChange();
      }
      if (event.affectsConfiguration("redmine-client.offlineSyncMode")) {
        void refreshOfflineSyncContext();
        views.settingsPresentation.refresh();
      }
      if (event.affectsConfiguration("redmine-client.ignoreSSLErrors")) {
        if (getIgnoreSSLErrors()) {
          showWarning(vscode.l10n.t("ignoreSSLErrors is enabled. Do not use in production."));
        }
      }
    }),
  );

  // ── 初期ロード ───────────────────────────────────────────────────────────
  vscode.workspace.textDocuments.forEach((document) => {
    registerEditorDocument(document);
  });

  views.unsyncedPresentation.refresh();
  views.ticketsPresentation.refresh();

  const initialEditor = vscode.window.activeTextEditor;
  refreshTicketEditorContexts(initialEditor);
  updateTicketStatus(initialEditor);

  return {
    waitForPendingConnectionReset,
  };
}

export function deactivate() {}
