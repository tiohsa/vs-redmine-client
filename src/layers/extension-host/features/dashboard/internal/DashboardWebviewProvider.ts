import * as crypto from "crypto";
import * as vscode from "vscode";
import type { DashboardStrings } from "../../../../../contracts/dashboardStrings";
import { buildDashboardStrings } from "./dashboardI18n";
import { DashboardController } from "./DashboardController";
import { DashboardMessageRouter } from "./DashboardMessageRouter";
import { DashboardStateStore } from "./DashboardStateStore";
import { DashboardFocusCoordinator } from "./DashboardFocusCoordinator";
import type { DashboardEvent, DashboardState } from "../../../../../contracts/dashboardProtocol";
import { VIEW_ID_DASHBOARD } from "../../../../../contracts/dashboardProtocol";
import type { SyncEngine } from "../../sync-core";

export { VIEW_ID_DASHBOARD };

const generateNonce = (): string => crypto.randomBytes(16).toString("base64");

export class DashboardWebviewProvider
  implements vscode.WebviewViewProvider, vscode.Disposable
{
  private view?: vscode.WebviewView;
  private latestState?: DashboardState;
  private readonly store: DashboardStateStore;
  private readonly controller: DashboardController;
  private readonly router: DashboardMessageRouter;
  private readonly focusCoordinator = new DashboardFocusCoordinator();
  private readonly disposables: vscode.Disposable[] = [];
  private readonly buildHtml?: (nonce: string, strings: DashboardStrings) => string;

  constructor(
    private readonly extensionUri: vscode.Uri,
    deps: {
      syncEngine?: SyncEngine;
      buildHtml?: (nonce: string, strings: DashboardStrings) => string;
    } = {},
  ) {
    this.buildHtml = deps.buildHtml;
    this.store = new DashboardStateStore();

    this.controller = new DashboardController({
      store: this.store,
      notifyOperationStarted: (requestId, label) => {
        this.send({ type: "operation.started", requestId, label });
      },
      notifySuccess: (requestId, msg, level) => {
        this.send({ type: "operation.success", requestId, message: msg, level });
      },
      notifyError: (requestId, msg) => {
        this.send({ type: "operation.error", requestId, message: msg });
      },
      notifyToast: (level, msg) => {
        this.send({ type: "toast", level, message: msg });
      },
      onTicketsRefreshed: () => {
        void this.controller.initialize();
      },
      revealUnsyncedView: () => this.view?.show(false),
      syncEngine: deps.syncEngine,
    });

    this.router = new DashboardMessageRouter(this.controller);

    // ストア変更を webview に流す
    this.disposables.push({
      dispose: this.store.subscribe((state) => {
        this.send({ type: "dashboard.state", state });
      }),
    });

    this.disposables.push(this.controller);
  }

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    token: vscode.CancellationToken,
  ): void {
    this.view = webviewView;
    this.focusCoordinator.setView(webviewView);

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    const nonce = generateNonce();

    this.disposables.push(
      webviewView.webview.onDidReceiveMessage(async (raw: unknown) => {
        if (token.isCancellationRequested) {
          return;
        }
        await this.router.route(raw, () => this.focusCoordinator.markReady(webviewView));
      }),
      webviewView.onDidChangeVisibility(() => {
        this.focusCoordinator.visibilityChanged();
        if (webviewView.visible && this.latestState) {
          this.send({ type: "dashboard.state", state: this.latestState });
        }
      }),
      webviewView.onDidDispose(() => {
        if (this.view !== webviewView) { return; }
        this.view = undefined;
        this.focusCoordinator.setView(undefined);
      }),
    );
    if (!this.buildHtml) {
      throw new Error("Dashboard HTML builder is required.");
    }
    webviewView.webview.html = this.buildHtml(nonce, buildDashboardStrings());
  }

  private send(event: DashboardEvent): void {
    if (event.type === "dashboard.state") {
      this.latestState = event.state;
    }
    if (!this.view?.visible) {
      return;
    }
    void this.view.webview.postMessage(event);
  }

  dispose(): void {
    this.focusCoordinator.cancel(new Error(vscode.l10n.t("The Dashboard view was closed before it was ready.")));
    this.disposables.forEach((d) => d.dispose());
  }

  focusTicketSearch(reveal: () => Thenable<unknown>): Promise<void> {
    return this.focusCoordinator.focus(reveal);
  }

  refreshTickets(): void {
    this.controller.refreshTickets();
  }

  revealCreatedTickets(ticketIds: readonly number[], connectionScope?: string): Promise<void> {
    return this.controller.revealCreatedTickets(ticketIds, { connectionScope });
  }

  revealCreatedComment(ticketId: number, commentId: number, connectionScope?: string): Promise<void> {
    return this.controller.revealCreatedComment(ticketId, commentId, { connectionScope });
  }

  toggleCompactMode(): void {
    this.send({ type: "view.toggleCompactMode" });
  }

  createNewTicketDraft(): Promise<void> {
    return this.controller.createNewTicketDraft();
  }

  refreshCommentsForTicket(ticketId: number): void {
    this.controller.refreshCommentsForTicket(ticketId);
  }

  refreshUnsynced(): void {
    this.controller.refreshUnsyncedPresentation();
  }

  refreshSettings(): void {
    this.controller.refreshSettings();
  }

  selectProject(projectId: number): Promise<void> {
    return this.controller.selectProject(projectId);
  }

  updateTicketSubject(ticketId: number, subject: string): void {
    this.controller.updateTicketSubject(ticketId, subject);
  }

  notifyTicketChanged(): void {
    this.controller.notifyTicketChanged();
  }

  resetForConnectionChange(): Promise<void> {
    return this.controller.resetForConnectionChange();
  }

  selectTicketForEditor(ticketId: number, connectionScope?: string): Promise<void> {
    return this.controller.selectTicketForEditor(ticketId, connectionScope);
  }

  selectCommentForEditor(
    target: { ticketId: number; commentId?: number; documentUri?: string },
    connectionScope?: string,
  ): Promise<void> {
    return this.controller.selectCommentForEditor(target, connectionScope);
  }

  getStateSnapshot(): DashboardState {
    return this.store.getState();
  }
}
