import * as vscode from "vscode";
import type { SyncStatus } from "../../app/syncController";
import type { SyncUnsyncedFileResult } from "../../commands/syncUnsyncedFile";
import { getCurrentConnectionScope } from "../../config/connectionScope";
import { commitOfflineDiscardAsync, prepareOfflineDiscard, type OfflineDiscardPlan } from "../../views/offlineSyncStore";
import type { DashboardUnsyncedItem, DashboardUnsyncedKey } from "../dashboardProtocol";
import type { DashboardServiceContext } from "./DashboardServiceContext";
import { discardReadOnlyDraftEntry, findDiscardableReadOnlyDraft } from "./dashboardReadOnlyDraftDiscard";
import { buildUnsyncedPendingChanges, matchesQueueKey } from "./dashboardUnsyncedPendingChanges";

type PendingView = ReturnType<typeof buildUnsyncedPendingChanges>;

export interface DashboardUnsyncedBulkActionsDeps {
  context: DashboardServiceContext;
  syncOne: (key: DashboardUnsyncedKey) => Promise<SyncUnsyncedFileResult | undefined>;
  resolveConflictInEditor: (
    key: DashboardUnsyncedKey,
    result: Extract<SyncUnsyncedFileResult, { status: "conflict" }>,
  ) => Promise<SyncStatus | undefined>;
  refreshAfterConflict: (key: DashboardUnsyncedKey, status: SyncStatus) => Promise<void>;
  refreshUnsynced: () => void;
  refreshTicketPresentation: () => void;
  collectPendingChanges: () => PendingView;
}

const isBulkSelectableItem = (item: DashboardUnsyncedItem): boolean =>
  !item.inProgress &&
  !item.requiresReview &&
  item.lifecycle !== "commit_unknown" &&
  item.lifecycle !== "recovery_pending";

const deduplicateKeys = (keys: readonly DashboardUnsyncedKey[]): DashboardUnsyncedKey[] => {
  const unique: DashboardUnsyncedKey[] = [];
  for (const key of keys) {
    if (!unique.some((existing) => matchesQueueKey(existing, key))) {
      unique.push(key);
    }
  }
  return unique;
};

export class DashboardUnsyncedBulkActions {
  constructor(private readonly deps: DashboardUnsyncedBulkActionsDeps) {}

  async handleSyncSelected(requestId: string, keys: readonly DashboardUnsyncedKey[]): Promise<void> {
    const scope = getCurrentConnectionScope();
    const currentItems = this.deps.collectPendingChanges().items;
    const eligible: DashboardUnsyncedKey[] = [];
    let skipped = 0;

    for (const key of deduplicateKeys(keys)) {
      const match = currentItems.find((item) => matchesQueueKey(item.key, key));
      if (!match || !isBulkSelectableItem(match) || match.canSync === false) {
        skipped++;
        continue;
      }
      eligible.push(match.key);
    }

    if (eligible.length === 0) {
      this.deps.refreshUnsynced();
      this.deps.context.notifySuccess(requestId, vscode.l10n.t("No selected items are eligible to sync."), "warning");
      return;
    }

    this.deps.context.notifyOperationStarted(requestId, vscode.l10n.t("Syncing selected…"));
    let synced = 0;
    let noChange = 0;
    let failed = 0;
    let paused = false;

    for (const key of eligible) {
      if (getCurrentConnectionScope() !== scope) {
        this.deps.refreshUnsynced();
        this.deps.refreshTicketPresentation();
        this.deps.context.notifyError(requestId, vscode.l10n.t("The connection changed. Remaining items were not synced."));
        return;
      }
      const outcome = await this.syncSingleItem(key);
      if (outcome === "synced") { synced++; }
      else if (outcome === "no_change") { noChange++; }
      else if (outcome === "paused") { failed++; paused = true; break; }
      else { failed++; }
    }

    this.deps.refreshUnsynced();
    this.deps.refreshTicketPresentation();
    if (synced > 0) {
      this.deps.context.onTicketsRefreshed();
    }
    this.notifySyncSelectedSummary(requestId, { succeeded: synced + noChange, failed, skipped, paused });
  }

  async handleDiscardSelected(
    requestId: string,
    keys: readonly DashboardUnsyncedKey[],
    pendingItemIds: readonly string[],
  ): Promise<void> {
    const initialScope = getCurrentConnectionScope();
    const initialGeneration = this.deps.context.store.getState().connectionGeneration;
    const pending = this.deps.collectPendingChanges();

    const { eligiblePlans, eligiblePendingIds, hasLaterChangesOnly, skipped: initialSkipped } =
      this.collectDiscardCandidates(initialScope, pending, keys, pendingItemIds);

    const totalTargets = eligiblePlans.length + eligiblePendingIds.length;
    if (totalTargets === 0) {
      this.deps.refreshUnsynced();
      this.deps.context.notifyError(requestId, vscode.l10n.t("No selected items can be discarded."));
      return;
    }

    const confirmed = await this.confirmBulkDiscard(initialScope, totalTargets, hasLaterChangesOnly);
    if (!confirmed) {
      this.deps.context.notifySuccess(requestId, vscode.l10n.t("Operation cancelled. Saved changes were retained."), "info");
      return;
    }
    if (this.hasContextChanged(initialScope, initialGeneration)) {
      this.deps.context.notifyError(requestId, vscode.l10n.t("The connection changed. Nothing was discarded."));
      return;
    }

    const execution = await this.executeBulkDiscard(initialScope, initialGeneration, eligiblePlans, eligiblePendingIds);
    this.deps.refreshUnsynced();
    this.deps.refreshTicketPresentation();
    this.notifyDiscardSelectedSummary(requestId, execution.discarded, initialSkipped + execution.skipped);
  }

  private async syncSingleItem(
    key: DashboardUnsyncedKey,
  ): Promise<"synced" | "no_change" | "failed" | "paused"> {
    const result = await this.deps.syncOne(key);
    if (result?.status === "conflict") {
      const status = await this.deps.resolveConflictInEditor(key, result);
      if (status === "uploaded" || status === "noChange" || status === "merged") {
        await this.deps.refreshAfterConflict(key, status);
        return status === "uploaded" ? "synced" : "no_change";
      }
      return "failed";
    }
    switch (result?.status) {
      case "success":
      case "queued":
        return "synced";
      case "no_change":
        return "no_change";
      case "cancelled":
      case "commit_unknown":
      case "recovery_pending":
        return "paused";
      default:
        return "failed";
    }
  }

  private notifySyncSelectedSummary(
    requestId: string,
    summary: { succeeded: number; failed: number; skipped: number; paused: boolean },
  ): void {
    const { succeeded, failed, skipped, paused } = summary;
    if (paused || (failed > 0 && succeeded > 0)) {
      this.deps.context.notifySuccess(
        requestId,
        vscode.l10n.t("Selected sync paused. Succeeded: {0} / Failed: {1} / Skipped: {2}.", succeeded, failed, skipped),
        "warning",
      );
      return;
    }
    if (failed > 0) {
      this.deps.context.notifyError(
        requestId,
        vscode.l10n.t("Selected sync failed. Failed: {0} / Skipped: {1}.", failed, skipped),
      );
      return;
    }
    if (skipped > 0) {
      this.deps.context.notifySuccess(
        requestId,
        vscode.l10n.t("Selected sync completed. Synced: {0} / Skipped: {1}.", succeeded, skipped),
        "info",
      );
      return;
    }
    this.deps.context.notifySuccess(
      requestId,
      vscode.l10n.t("Selected sync completed. Synced: {0}.", succeeded),
    );
  }

  private collectDiscardCandidates(
    scope: string,
    pending: PendingView,
    keys: readonly DashboardUnsyncedKey[],
    pendingItemIds: readonly string[],
  ): {
    eligiblePlans: OfflineDiscardPlan[];
    eligiblePendingIds: string[];
    hasLaterChangesOnly: boolean;
    skipped: number;
  } {
    const eligiblePlans: OfflineDiscardPlan[] = [];
    const eligiblePendingIds: string[] = [];
    let hasLaterChangesOnly = false;
    let skipped = 0;

    for (const key of deduplicateKeys(keys)) {
      const match = pending.items.find((item) => matchesQueueKey(item.key, key));
      if (!match || !isBulkSelectableItem(match)) {
        skipped++;
        continue;
      }
      const plan = prepareOfflineDiscard(match.key, scope);
      if (plan.mode === "none") {
        skipped++;
        continue;
      }
      if (plan.mode === "nextIntent") {
        hasLaterChangesOnly = true;
      }
      eligiblePlans.push(plan);
    }

    for (const itemId of new Set(pendingItemIds)) {
      const localEntry = pending.local.find((entry) => entry.row.id === itemId);
      if (!localEntry || localEntry.row.open !== "preview" || localEntry.row.canDiscard !== true) {
        skipped++;
        continue;
      }
      eligiblePendingIds.push(itemId);
    }

    return { eligiblePlans, eligiblePendingIds, hasLaterChangesOnly, skipped };
  }

  private async confirmBulkDiscard(
    scope: string,
    totalTargets: number,
    hasLaterChangesOnly: boolean,
  ): Promise<boolean> {
    const confirmLabel = vscode.l10n.t("Discard {0} selected", totalTargets);
    const detailLines = [
      vscode.l10n.t("Connection: {0}", scope),
      ...(hasLaterChangesOnly
        ? [vscode.l10n.t("Includes later local changes only (recovery checkpoints will be preserved).")]
        : []),
      vscode.l10n.t("Unsynced local changes and selected local drafts will be discarded. Tickets and comments on Redmine will not be deleted."),
    ];
    const selected = await vscode.window.showWarningMessage(
      vscode.l10n.t("Discard {0} selected items?", totalTargets),
      { modal: true, detail: detailLines.join("\n") },
      confirmLabel,
    );
    return selected === confirmLabel;
  }

  private async executeBulkDiscard(
    scope: string,
    generation: number,
    eligiblePlans: readonly OfflineDiscardPlan[],
    eligiblePendingIds: readonly string[],
  ): Promise<{ discarded: number; skipped: number }> {
    let discarded = 0;
    let skipped = 0;

    for (const [index, plan] of eligiblePlans.entries()) {
      if (this.hasContextChanged(scope, generation)) {
        skipped += eligiblePlans.length - index + eligiblePendingIds.length;
        return { discarded, skipped };
      }
      const result = await commitOfflineDiscardAsync(plan);
      if (result === "discarded" || result === "discarded_next") {
        discarded++;
      } else {
        skipped++;
      }
    }

    if (eligiblePendingIds.length > 0) {
      if (this.hasContextChanged(scope, generation)) {
        skipped += eligiblePendingIds.length;
        return { discarded, skipped };
      }
      const currentLocal = this.deps.collectPendingChanges().local;
      for (const [index, itemId] of eligiblePendingIds.entries()) {
        if (this.hasContextChanged(scope, generation)) {
          skipped += eligiblePendingIds.length - index;
          break;
        }
        try {
          const entry = findDiscardableReadOnlyDraft({ scope, generation, local: currentLocal }, itemId);
          discardReadOnlyDraftEntry(scope, entry.members);
          discarded++;
        } catch {
          skipped++;
        }
      }
    }

    return { discarded, skipped };
  }

  private hasContextChanged(scope: string, generation: number): boolean {
    return (
      getCurrentConnectionScope() !== scope ||
      this.deps.context.store.getState().connectionGeneration !== generation
    );
  }

  private notifyDiscardSelectedSummary(requestId: string, discarded: number, skipped: number): void {
    if (discarded === 0) {
      this.deps.context.notifyError(requestId, vscode.l10n.t("No selected items were discarded. Refresh and try again."));
      return;
    }
    if (skipped > 0) {
      this.deps.context.notifySuccess(
        requestId,
        vscode.l10n.t("Discarded {0} items; skipped {1} items.", discarded, skipped),
        "warning",
      );
      return;
    }
    this.deps.context.notifySuccess(requestId, vscode.l10n.t("Discarded {0} selected items.", discarded));
  }
}
