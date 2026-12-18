import type {
  CommentPresentationPort,
  SettingsPresentationPort,
  SyncController,
  SyncEngine,
  TicketPresentationPort,
  UnsyncedPresentationPort,
} from "../features/sync-core";
import type { DashboardWebviewProvider } from "../features/dashboard";

export interface CommandDeps {
  ticketsPresentation: TicketPresentationPort;
  commentsPresentation: CommentPresentationPort;
  unsyncedPresentation: UnsyncedPresentationPort;
  settingsPresentation: SettingsPresentationPort;
  dashboardProvider: DashboardWebviewProvider;
  sync: Pick<SyncController, "syncEditorAndNotify">;
  syncEngine?: SyncEngine;
}
