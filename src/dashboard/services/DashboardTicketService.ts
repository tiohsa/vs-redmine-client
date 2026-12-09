import * as vscode from "vscode";
import type { DashboardMetadataOption, DashboardQuickFilter, DashboardSearchScope, DashboardState } from "../dashboardProtocol";
import type { DashboardServiceContext } from "./DashboardServiceContext";
import { getIncludeChildProjects, getTicketListLimit } from "../../config/settings";
import { listIssues as fetchIssues, type IssuesListInput } from "../../redmine/issues";
import { listProjectMembers as fetchProjectMembers } from "../../redmine/projects";
import { rememberTicketSummaries } from "../../views/ticketSummaryStore";
import type { Ticket } from "../../redmine/types";
import { applyTicketFilters, applyTicketSort, type TicketListSettings } from "../../views/projectListSettings";
import { applyTicketOverlay, buildTicketDashboardNodes, buildTicketDetail } from "../viewModels/ticketDashboardViewModel";
import { showTicketPreview } from "../../views/ticketPreview";
import { openIssueInBrowser } from "../../commands/openInBrowser";
import type { ResolvedProject } from "../resolveProject";
import { getCurrentConnectionScope } from "../../config/connectionScope";
import {
  buildServerIssueFilters,
  collectLocalSyncCandidateIds,
  hasActiveServerFilter,
  mergeTicketsById,
  needsLocalEditingOnly,
  toIssuesListFilterOptions,
  type ServerIssueFilterParams,
} from "./ticketServerFilter";

type SearchPage = { offset: number; total?: number };
type FilterSearchPage = SearchPage & { ids: number[] };
type TicketSearch = {
  query: string;
  scope: DashboardSearchScope;
  includeChildProjects: boolean;
  subject: SearchPage;
  description: SearchPage;
  tracker?: FilterSearchPage;
  assignee?: FilterSearchPage;
  directId?: number;
};

export interface DashboardTicketPaginationSnapshot {
  contextRevision: number;
  query: string;
  projectIssueOffset?: number;
  search?: TicketSearch;
}

export class DashboardTicketService {
  private ticketLoadGeneration = 0;
  private searchContextRevision = 0;
  private projectIssueOffset?: number;
  private searchQuery = "";
  private search?: TicketSearch;
  private quickFilters = new Set<DashboardQuickFilter>();
  private ensuredOnlyIds = new Set<number>();
  private projectMembersCache = new Map<number, DashboardMetadataOption[]>();
  private projectMembersLoading = new Set<number>();
  private membersCacheGeneration = 0;
  private lastLoadedWithPriorities = false;
  private lastLoadedWithUserId: number | undefined;
  private lastLoadedWithStatusClosedMeta = false;
  private lastLoadedCapabilities?: DashboardState["quickFilterCapabilities"];
  private loadMoreFlight?: { key: string; promise: Promise<void> };

  constructor(private readonly deps: {
    context: DashboardServiceContext;
    getResolvedProject: () => ResolvedProject | undefined;
    getTickets: () => Ticket[];
    setTickets: (tickets: Ticket[]) => void;
    getTotalCount: () => number;
    setTotalCount: (count: number) => void;
    getSettings: () => TicketListSettings;
    loadComments: (
      ticketId: number,
      throwOnError?: boolean,
      selection?: { commentId?: number; documentUri?: string },
    ) => Promise<void>;
    refreshUnsynced: () => void;
    onSearchAccepted?: () => void;
    listIssues?: typeof fetchIssues;
    listProjectMembers?: typeof fetchProjectMembers;
  }) {}

  setQuickFilters(filters: readonly DashboardQuickFilter[]): boolean {
    const next = new Set(filters);
    if (next.size === this.quickFilters.size && Array.from(next).every((item) => this.quickFilters.has(item))) {
      return false;
    }
    this.quickFilters = next;
    return true;
  }

  async setQuickFiltersAndReload(filters: readonly DashboardQuickFilter[]): Promise<void> {
    if (!this.setQuickFilters(filters)) {
      return;
    }
    await this.loadTickets();
  }

  requiresMetadataReload(): boolean {
    const state = this.deps.context.store.getState();
    const hasPriorities = state.metadataOptions.priorities.length > 0;
    if (this.quickFilters.has("high") && hasPriorities && !this.lastLoadedWithPriorities) {
      return true;
    }
    if (this.lastLoadedCapabilities) {
      const mineBecameUnavailable =
        this.quickFilters.has("mine") &&
        (this.lastLoadedCapabilities.mine === "unavailable") !== (state.quickFilterCapabilities.mine === "unavailable");
      const openBecameUnavailable =
        this.quickFilters.has("open") &&
        (this.lastLoadedCapabilities.open === "unavailable") !== (state.quickFilterCapabilities.open === "unavailable");
      if (mineBecameUnavailable || openBecameUnavailable) {
        return true;
      }
    }
    const settingsFilters = this.deps.getSettings().filters;
    if (
      this.quickFilters.has("mine") &&
      state.quickFilterCapabilities.mine !== "unavailable" &&
      settingsFilters.assigneeIds.length > 0 &&
      state.currentUserId !== undefined &&
      this.lastLoadedWithUserId !== state.currentUserId
    ) {
      return true;
    }
    const hasStatusClosedMeta = state.metadataOptions.statuses.some((status) => typeof status.isClosed === "boolean");
    const wantsOpenOnly =
      this.quickFilters.has("overdue") ||
      (this.quickFilters.has("open") && state.quickFilterCapabilities.open !== "unavailable");
    if (
      settingsFilters.statusIds.length > 0 &&
      wantsOpenOnly &&
      hasStatusClosedMeta &&
      !this.lastLoadedWithStatusClosedMeta
    ) {
      return true;
    }
    return false;
  }

  // プロジェクト切替の永続化を待つ間も、旧検索の応答を受け付けない。
  prepareSearch(query = this.searchQuery): void {
    this.searchContextRevision++;
    this.invalidate(false);
    this.searchQuery = query.trim();
  }

  async searchTickets(rawQuery: string, scope?: DashboardSearchScope): Promise<void> {
    const project = this.deps.getResolvedProject();
    if (scope && (scope.kind === "all" ? !!project : scope.projectId !== project?.id)) {
      return;
    }
    this.deps.onSearchAccepted?.();
    this.prepareSearch(rawQuery);
    const { store } = this.deps.context;
    const workPanel = store.getState().workPanel;
    store.update({ selectedTicketId: undefined, selectedTicket: undefined,
      workPanel: workPanel?.mode === "detail" ? undefined : workPanel,
      comments: { loading: false, items: [] }, editOptions: undefined });
    await this.loadTickets();
  }

  // 旧Webviewからの要求も同じ検索処理を通す。
  async searchAllProjects(rawQuery: string): Promise<void> {
    await this.searchTickets(rawQuery, { kind: "all" });
  }

  async loadTickets(
    throwOnError = false,
    options?: { ensureTicketIds?: readonly number[]; limitOverride?: number },
  ): Promise<void> {
    const generation = ++this.ticketLoadGeneration;
    this.projectIssueOffset = undefined;
    this.ensuredOnlyIds.clear();
    const normalizedEnsureIds = Array.from(
      new Set((options?.ensureTicketIds ?? []).filter((id) => Number.isInteger(id) && id > 0)),
    );
    const { store } = this.deps.context;
    const project = this.deps.getResolvedProject();
    const includeChildProjects = getIncludeChildProjects();
    const scope: DashboardSearchScope = project ? { kind: "project", projectId: project.id } : { kind: "all" };
    const query = this.searchQuery;
    const state = store.getState();
    this.lastLoadedWithPriorities = state.metadataOptions.priorities.length > 0;
    this.lastLoadedWithUserId = state.currentUserId;
    this.lastLoadedWithStatusClosedMeta = state.metadataOptions.statuses.some((status) => typeof status.isClosed === "boolean");
    this.lastLoadedCapabilities = { ...state.quickFilterCapabilities };
    store.update({
      ticketSearch: { query, scope, includeChildProjects },
      selectedProject: project ? { id: project.id, name: project.name } : undefined,
      includeChildProjects,
      loading: { ...store.getState().loading, tickets: true, moreTickets: false },
      errors: { ...store.getState().errors, tickets: undefined, moreTickets: undefined },
    });
    if (project) {
      if (query && !this.projectMembersCache.has(project.id)) {
        await this.ensureProjectMembers(project.id, false);
        if (generation !== this.ticketLoadGeneration) { return; }
      } else {
        void this.ensureProjectMembers(project.id);
      }
    }
    this.search = query
      ? this.createTicketSearch(query, scope, includeChildProjects, project?.id)
      : undefined;
    try {
      const serverFilters = this.resolveServerFilters();
      const editingOnly = needsLocalEditingOnly(this.quickFilters, this.deps.getSettings().filters.syncFilter);
      if (editingOnly) {
        await this.loadEditingTickets(project?.id, includeChildProjects, normalizedEnsureIds, generation);
      } else if (this.search) {
        await this.loadSearchPage(this.search, generation, true, serverFilters, options?.limitOverride);
        if (generation !== this.ticketLoadGeneration) { return; }
        await this.ensureSupplementalTickets(
          project?.id,
          project ? includeChildProjects : true,
          normalizedEnsureIds,
          generation,
          true,
          serverFilters,
        );
      } else {
        const effectiveIncludeChildren = project ? includeChildProjects : true;
        const limit = options?.limitOverride ?? getTicketListLimit();
        let loaded: Ticket[] = [];
        let totalCount = 0;
        let nextOffset = 0;
        if (!serverFilters.impossibleFilter) {
          const result = await this.listIssues({
            ...(project ? { projectId: project.id } : {}),
            includeChildProjects: effectiveIncludeChildren,
            ...toIssuesListFilterOptions(serverFilters),
            limit,
            offset: 0,
          });
          if (generation !== this.ticketLoadGeneration) { return; }
          nextOffset = result.nextOffset ?? (result.offset + result.tickets.length);
          loaded = mergeTicketsById([], result.tickets);
          totalCount = result.totalCount;
        }
        this.projectIssueOffset = nextOffset;
        this.deps.setTickets(loaded);
        this.deps.setTotalCount(totalCount);
        await this.ensureSupplementalTickets(
          project?.id,
          effectiveIncludeChildren,
          normalizedEnsureIds,
          generation,
          false,
          serverFilters,
        );
      }
      if (generation !== this.ticketLoadGeneration) { return; }
      rememberTicketSummaries(this.deps.getTickets());
      this.deps.refreshUnsynced();
      this.pushTickets();
      store.updateNested("loading", { tickets: false });
    } catch (err) {
      if (generation !== this.ticketLoadGeneration) { return; }
      const message = err instanceof Error ? err.message : String(err);
      store.update({
        loading: { ...store.getState().loading, tickets: false },
        errors: { ...store.getState().errors, tickets: vscode.l10n.t("Failed to load tickets: {0}", message) },
      });
      if (throwOnError) { throw err; }
    }
  }

  loadMoreTickets(): Promise<void> {
    const generation = this.ticketLoadGeneration;
    if (this.deps.context.store.getState().loading.tickets || !this.hasMoreTickets()) {
      return this.loadMoreFlight?.promise ?? Promise.resolve();
    }
    const key = String(generation);
    if (this.loadMoreFlight?.key === key) { return this.loadMoreFlight.promise; }
    const promise = this.loadMoreTicketsNow(generation).finally(() => {
      if (this.loadMoreFlight?.promise === promise) { this.loadMoreFlight = undefined; }
    });
    this.loadMoreFlight = { key, promise };
    return promise;
  }

  invalidate(clearSearch = true): void {
    this.ticketLoadGeneration++;
    this.projectIssueOffset = undefined;
    this.search = undefined;
    this.ensuredOnlyIds.clear();
    this.loadMoreFlight = undefined;
    if (clearSearch) {
      this.searchContextRevision++;
      this.searchQuery = "";
      this.membersCacheGeneration++;
      this.projectMembersCache.clear();
      this.projectMembersLoading.clear();
    }
    const { store } = this.deps.context;
    if (store.getState().loading.moreTickets || store.getState().errors.moreTickets) {
      store.update({
        loading: { ...store.getState().loading, moreTickets: false },
        errors: { ...store.getState().errors, moreTickets: undefined },
      });
    }
  }

  snapshotPagination(): DashboardTicketPaginationSnapshot {
    return structuredClone({ contextRevision: this.searchContextRevision, query: this.searchQuery, projectIssueOffset: this.projectIssueOffset, search: this.search });
  }

  isPaginationSnapshotCurrent(snapshot: DashboardTicketPaginationSnapshot): boolean {
    return snapshot.contextRevision === this.searchContextRevision;
  }

  restorePagination(snapshot: DashboardTicketPaginationSnapshot): void {
    if (!this.isPaginationSnapshotCurrent(snapshot)) { return; }
    // 通信中のPromiseや世代は復元せず、旧応答を破棄したまま取得位置だけを戻す。
    this.invalidate(false);
    this.searchQuery = snapshot.query;
    this.projectIssueOffset = snapshot.projectIssueOffset;
    this.search = structuredClone(snapshot.search);
  }

  private async loadMoreTicketsNow(generation: number): Promise<void> {
    const { store } = this.deps.context;
    const project = this.deps.getResolvedProject();
    const serverFilters = this.resolveServerFilters();
    store.update({
      loading: { ...store.getState().loading, moreTickets: true },
      errors: { ...store.getState().errors, moreTickets: undefined },
    });
    try {
      if (needsLocalEditingOnly(this.quickFilters, this.deps.getSettings().filters.syncFilter)) {
        return;
      }
      if (this.search) {
        await this.loadSearchPage(this.search, generation, false, serverFilters);
      } else if (!serverFilters.impossibleFilter) {
        const tickets = this.deps.getTickets();
        const currentOffset = this.projectIssueOffset ?? tickets.length;
        const includeChildProjects = project ? getIncludeChildProjects() : true;
        const result = await this.listIssues({
          ...(project ? { projectId: project.id } : {}),
          includeChildProjects,
          ...toIssuesListFilterOptions(serverFilters),
          limit: getTicketListLimit(),
          offset: currentOffset,
        });
        if (generation !== this.ticketLoadGeneration) { return; }
        if (result.totalCount !== this.deps.getTotalCount()) {
          const reloadLimit = Math.max(getTicketListLimit(), currentOffset + result.tickets.length);
          await this.loadTickets(false, { limitOverride: reloadLimit });
          return;
        }
        this.projectIssueOffset = result.nextOffset ?? (result.offset + result.tickets.length);
        for (const ticket of result.tickets) {
          this.ensuredOnlyIds.delete(ticket.id);
        }
        const merged = mergeTicketsById(tickets, result.tickets);
        this.deps.setTickets(merged);
        this.deps.setTotalCount(result.totalCount);
      }
      if (generation !== this.ticketLoadGeneration) { return; }
      rememberTicketSummaries(this.deps.getTickets());
      store.updateNested("errors", { moreTickets: undefined });
      this.pushTickets();
    } catch (err) {
      if (generation !== this.ticketLoadGeneration) { return; }
      const message = err instanceof Error ? err.message : String(err);
      store.updateNested("errors", { moreTickets: vscode.l10n.t("Failed to load more: {0}", message) });
    } finally {
      if (generation === this.ticketLoadGeneration) { store.updateNested("loading", { moreTickets: false }); }
    }
  }

  private createTicketSearch(
    query: string,
    scope: DashboardSearchScope,
    includeChildProjects: boolean,
    projectId?: number,
  ): TicketSearch {
    const onlyId = /^#\d+$/.test(query);
    const search: TicketSearch = {
      query,
      scope,
      includeChildProjects,
      subject: { offset: 0 },
      description: { offset: 0 },
    };
    if (onlyId) {
      return search;
    }
    const needle = query.toLowerCase();
    const settingsFilters = this.deps.getSettings().filters;
    const trackers = this.deps.context.store.getState().metadataOptions.trackers;
    const matchedTrackerIds = trackers
      .filter((tracker) => tracker.name.toLowerCase().includes(needle))
      .map((tracker) => tracker.id)
      .filter((id) => settingsFilters.trackerIds.length === 0 || settingsFilters.trackerIds.includes(id));
    if (matchedTrackerIds.length > 0) {
      search.tracker = { offset: 0, ids: matchedTrackerIds };
    }

    const assignees = this.collectKnownAssignees(projectId);
    const matchedAssigneeIds = assignees
      .filter((assignee) => assignee.name.toLowerCase().includes(needle))
      .map((assignee) => assignee.id)
      .filter((id) => this.matchesActiveAssigneeConstraint(id));
    if (matchedAssigneeIds.length > 0) {
      search.assignee = { offset: 0, ids: matchedAssigneeIds };
    }
    return search;
  }

  private matchesActiveAssigneeConstraint(assigneeId: number): boolean {
    const state = this.deps.context.store.getState();
    const settingsFilters = this.deps.getSettings().filters;
    const mineActive = this.quickFilters.has("mine") && state.quickFilterCapabilities.mine !== "unavailable";
    if (mineActive && (state.currentUserId === undefined || assigneeId !== state.currentUserId)) {
      return false;
    }
    if (settingsFilters.assigneeIds.length > 0 && !settingsFilters.assigneeIds.includes(assigneeId)) {
      return false;
    }
    return true;
  }

  private async loadSearchPage(
    search: TicketSearch,
    generation: number,
    first: boolean,
    serverFilters: ServerIssueFilterParams,
    limitOverride?: number,
  ): Promise<void> {
    if (serverFilters.impossibleFilter) {
      search.subject = { offset: 0, total: 0 };
      search.description = { offset: 0, total: 0 };
      if (search.tracker) { search.tracker = { ...search.tracker, offset: 0, total: 0 }; }
      if (search.assignee) { search.assignee = { ...search.assignee, offset: 0, total: 0 }; }
      if (first) {
        this.deps.setTickets([]);
        this.deps.setTotalCount(0);
      }
      return;
    }
    const base = {
      projectId: search.scope.kind === "project" ? search.scope.projectId : undefined,
      includeChildProjects: search.includeChildProjects,
      limit: limitOverride ?? getTicketListLimit(),
      ...toIssuesListFilterOptions(serverFilters),
    };
    const onlyId = /^#\d+$/.test(search.query);
    const id = /^#?\d+$/.test(search.query) ? Number(search.query.replace(/^#/, "")) : undefined;
    const readTextPage = async (field: "subject" | "description") => {
      const page = search[field];
      if (onlyId || (page.total !== undefined && page.offset >= page.total)) { return undefined; }
      return this.listIssues({ ...base, offset: page.offset,
        ...(field === "subject" ? { subjectQuery: search.query } : { descriptionQuery: search.query }) });
    };
    const readFilterPage = async (
      page: FilterSearchPage | undefined,
      extra: Partial<IssuesListInput>,
    ) => {
      if (!page || onlyId || (page.total !== undefined && page.offset >= page.total)) {
        return undefined;
      }
      return this.listIssues({ ...base, ...extra, offset: page.offset });
    };
    // 全問い合わせが成功してからoffsetと結果を反映する。失敗時は同じページを再試行できる。
    const [subject, description, tracker, assignee, direct] = await Promise.all([
      readTextPage("subject"),
      readTextPage("description"),
      readFilterPage(search.tracker, search.tracker ? { trackerIds: search.tracker.ids } : {}),
      readFilterPage(search.assignee, search.assignee ? { assigneeFilter: { ids: search.assignee.ids, includeUnassigned: false } } : {}),
      first && id !== undefined && Number.isSafeInteger(id) && id > 0
        ? this.listIssues({ ...base, offset: 0, issueIds: [id] }) : undefined,
    ]);
    if (generation !== this.ticketLoadGeneration) { return; }
    if (!first && (
      (subject && subject.totalCount !== search.subject.total) ||
      (description && description.totalCount !== search.description.total) ||
      (tracker && tracker.totalCount !== search.tracker?.total) ||
      (assignee && assignee.totalCount !== search.assignee?.total)
    )) {
      const reloadLimit = Math.max(
        getTicketListLimit(),
        search.subject.offset + (subject?.tickets.length ?? 0),
        search.description.offset + (description?.tickets.length ?? 0),
        (search.tracker?.offset ?? 0) + (tracker?.tickets.length ?? 0),
        (search.assignee?.offset ?? 0) + (assignee?.tickets.length ?? 0),
      );
      await this.loadTickets(false, { limitOverride: reloadLimit });
      return;
    }
    for (const [field, result] of [["subject", subject], ["description", description]] as const) {
      if (result) {
        const offset = result.nextOffset ?? (result.offset + result.tickets.length);
        search[field] = { offset, total: result.tickets.length ? result.totalCount : offset };
      } else if (onlyId) { search[field] = { offset: 0, total: 0 }; }
    }
    for (const [field, result] of [["tracker", tracker], ["assignee", assignee]] as const) {
      const currentPage = search[field];
      if (result && currentPage) {
        const offset = result.nextOffset ?? (result.offset + result.tickets.length);
        search[field] = {
          ...currentPage,
          offset,
          total: result.tickets.length ? result.totalCount : offset,
        };
      }
    }
    if (first) { search.directId = direct?.tickets.find(ticket => ticket.id === id)?.id; }
    const additions = [
      ...(direct?.tickets ?? []),
      ...(subject?.tickets ?? []),
      ...(description?.tickets ?? []),
      ...(tracker?.tickets ?? []),
      ...(assignee?.tickets ?? []),
    ];
    const tickets = mergeTicketsById(first ? [] : this.deps.getTickets(), additions);
    tickets.sort((a, b) => Number(b.id === search.directId) - Number(a.id === search.directId) || b.id - a.id);
    this.deps.setTickets(tickets);
    const knownTotals = [search.subject.total, search.description.total, search.tracker?.total, search.assignee?.total]
      .filter((value): value is number => value !== undefined);
    // OR検索の総数は未確定。UIは読み込み済み件数を表示する。
    this.deps.setTotalCount(this.hasMoreTickets() ? Math.max(tickets.length, ...knownTotals) : tickets.length);
  }

  private async loadEditingTickets(
    projectId: number | undefined,
    includeChildProjects: boolean,
    ensureTicketIds: readonly number[],
    generation: number,
  ): Promise<void> {
    const candidateIds = Array.from(
      new Set([
        ...collectLocalSyncCandidateIds(getCurrentConnectionScope()),
        ...ensureTicketIds,
      ]),
    );
    if (candidateIds.length === 0) {
      this.projectIssueOffset = 0;
      this.deps.setTickets([]);
      this.deps.setTotalCount(0);
      return;
    }
    const effectiveIncludeChildren = projectId !== undefined ? includeChildProjects : true;
    const result = await this.listIssues({
      ...(projectId !== undefined ? { projectId } : {}),
      includeChildProjects: effectiveIncludeChildren,
      limit: candidateIds.length,
      offset: 0,
      issueIds: candidateIds,
    });
    if (generation !== this.ticketLoadGeneration) { return; }
    let loaded = mergeTicketsById([], result.tickets);
    if (this.search) {
      const queryLower = this.search.query.toLowerCase();
      const onlyId = /^#\d+$/.test(this.search.query);
      const numericId = /^#?\d+$/.test(this.search.query)
        ? Number(this.search.query.replace(/^#/, ""))
        : undefined;
      loaded = loaded.filter((ticket) => {
        if (onlyId) {
          return ticket.id === numericId;
        }
        return (
          (numericId !== undefined && ticket.id === numericId) ||
          ticket.subject.toLowerCase().includes(queryLower) ||
          (ticket.description?.toLowerCase().includes(queryLower) ?? false) ||
          (ticket.trackerName?.toLowerCase().includes(queryLower) ?? false) ||
          (ticket.assigneeName?.toLowerCase().includes(queryLower) ?? false)
        );
      });
      if (numericId !== undefined && loaded.some((ticket) => ticket.id === numericId)) {
        this.search.directId = numericId;
      }
      this.search.subject = { offset: 0, total: 0 };
      this.search.description = { offset: 0, total: 0 };
    }
    loaded.sort((a, b) => Number(b.id === this.search?.directId) - Number(a.id === this.search?.directId) || b.id - a.id);
    this.projectIssueOffset = loaded.length;
    this.deps.setTickets(loaded);
    this.deps.setTotalCount(loaded.length);
  }

  private matchesActiveSearch(ticket: Ticket, search: TicketSearch): boolean {
    const queryLower = search.query.toLowerCase();
    const onlyId = /^#\d+$/.test(search.query);
    const numericId = /^#?\d+$/.test(search.query) ? Number(search.query.replace(/^#/, "")) : undefined;
    if (onlyId) {
      return ticket.id === numericId;
    }
    if (numericId !== undefined && ticket.id === numericId) {
      return true;
    }
    if (ticket.subject.toLowerCase().includes(queryLower)) {
      return true;
    }
    if (ticket.description?.toLowerCase().includes(queryLower)) {
      return true;
    }
    if (
      search.tracker &&
      ((ticket.trackerId !== undefined && search.tracker.ids.includes(ticket.trackerId)) ||
        (ticket.trackerName?.toLowerCase().includes(queryLower) ?? false))
    ) {
      return true;
    }
    if (
      search.assignee &&
      ((ticket.assigneeId !== undefined && search.assignee.ids.includes(ticket.assigneeId)) ||
        (ticket.assigneeName?.toLowerCase().includes(queryLower) ?? false))
    ) {
      return true;
    }
    return false;
  }

  private async ensureSupplementalTickets(
    projectId: number | undefined,
    includeChildProjects: boolean,
    ensureTicketIds: readonly number[],
    generation: number,
    isSearchMode: boolean,
    serverFilters: ServerIssueFilterParams,
  ): Promise<void> {
    const localIds = !isSearchMode && hasActiveServerFilter(serverFilters)
      ? collectLocalSyncCandidateIds(getCurrentConnectionScope())
      : [];
    const ensureSet = new Set(ensureTicketIds);
    const current = this.deps.getTickets();
    const currentIds = new Set(current.map((ticket) => ticket.id));
    const missingIds = Array.from(new Set([...ensureTicketIds, ...localIds])).filter((id) => !currentIds.has(id));
    if (missingIds.length === 0) {
      return;
    }
    try {
      const ensured = await this.listIssues({
        ...(projectId !== undefined ? { projectId } : {}),
        includeChildProjects,
        limit: missingIds.length,
        offset: 0,
        issueIds: missingIds,
      });
      if (generation !== this.ticketLoadGeneration) { return; }
      const search = this.search;
      const eligible = isSearchMode && search
        ? ensured.tickets.filter((ticket) => this.matchesActiveSearch(ticket, search))
        : ensured.tickets;
      if (eligible.length === 0) {
        return;
      }
      for (const ticket of eligible) {
        if (ensureSet.has(ticket.id) && !currentIds.has(ticket.id)) {
          this.ensuredOnlyIds.add(ticket.id);
        }
      }
      const merged = mergeTicketsById(current, eligible);
      if (isSearchMode && search) {
        merged.sort((a, b) => Number(b.id === search.directId) - Number(a.id === search.directId) || b.id - a.id);
      }
      this.deps.setTickets(merged);
      if (isSearchMode) {
        this.deps.setTotalCount(this.hasMoreTickets() ? Math.max(this.deps.getTotalCount(), merged.length) : merged.length);
      }
    } catch {
    }
  }

  private resolveServerFilters(): ServerIssueFilterParams {
    const state = this.deps.context.store.getState();
    return buildServerIssueFilters({
      settingsFilters: this.deps.getSettings().filters,
      quickFilters: this.quickFilters,
      priorities: state.metadataOptions.priorities,
      statuses: state.metadataOptions.statuses,
      quickFilterCapabilities: state.quickFilterCapabilities,
      currentUserId: state.currentUserId,
    });
  }

  private async ensureProjectMembers(projectId: number, pushOnComplete = true): Promise<void> {
    if (this.projectMembersCache.has(projectId) || this.projectMembersLoading.has(projectId)) {
      return;
    }
    const fetchMembers = this.deps.listProjectMembers ?? (this.deps.listIssues ? undefined : fetchProjectMembers);
    if (!fetchMembers) {
      return;
    }
    const cacheGeneration = this.membersCacheGeneration;
    const scope = getCurrentConnectionScope();
    this.projectMembersLoading.add(projectId);
    try {
      const members = await fetchMembers(projectId);
      if (cacheGeneration !== this.membersCacheGeneration || scope !== getCurrentConnectionScope()) {
        return;
      }
      this.projectMembersCache.set(projectId, members);
      if (pushOnComplete && this.deps.getResolvedProject()?.id === projectId && !this.deps.context.store.getState().loading.tickets) {
        this.pushTickets();
      }
    } catch {
    } finally {
      if (cacheGeneration === this.membersCacheGeneration) {
        this.projectMembersLoading.delete(projectId);
      }
    }
  }

  private collectKnownAssignees(projectId?: number): DashboardMetadataOption[] {
    const map = new Map<number, string>();
    for (const ticket of this.deps.getTickets()) {
      if (ticket.assigneeId !== undefined) {
        map.set(ticket.assigneeId, ticket.assigneeName ?? `User #${ticket.assigneeId}`);
      }
    }
    if (projectId !== undefined) {
      for (const member of this.projectMembersCache.get(projectId) ?? []) {
        if (!map.has(member.id)) {
          map.set(member.id, member.name);
        }
      }
    } else {
      for (const members of this.projectMembersCache.values()) {
        for (const member of members) {
          if (!map.has(member.id)) {
            map.set(member.id, member.name);
          }
        }
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((left, right) => left.name.localeCompare(right.name, "ja"));
  }

  async selectTicket(
    ticketId: number,
    throwOnCommentError = false,
    commentSelection?: { commentId?: number; documentUri?: string },
  ): Promise<void> {
    const { store } = this.deps.context;
    const tickets = this.deps.getTickets();
    const ticket = tickets.find((t) => t.id === ticketId);
    if (!ticket) {
      return;
    }
    store.update({
      selectedTicketId: ticketId,
      selectedTicket: buildTicketDetail(ticket, tickets),
      workPanel: { mode: "detail", ticketId },
    });
    await this.deps.loadComments(ticketId, throwOnCommentError, commentSelection);
  }

  async openEditor(ticketId: number, preserveFocus?: boolean): Promise<void> {
    const ticket = this.deps.getTickets().find((t) => t.id === ticketId);
    if (ticket) {
      await showTicketPreview(ticket, { preserveFocus });
    }
  }

  async openInBrowser(ticketId: number): Promise<void> {
    if (!this.deps.getTickets().some((ticket) => ticket.id === ticketId)) {
      void vscode.window.showErrorMessage(vscode.l10n.t("The selected ticket is no longer available."));
      return;
    }
    await openIssueInBrowser({ ticketId });
  }

  removeDeletedTickets(ticketIds: readonly number[]): void {
    const deletedIds = new Set(ticketIds);
    for (const id of deletedIds) {
      this.ensuredOnlyIds.delete(id);
    }
    const currentTickets = this.deps.getTickets();
    const remaining = currentTickets.filter(ticket => !deletedIds.has(ticket.id));
    const removed = currentTickets.length - remaining.length;
    if (removed === 0) { return; }
    this.deps.setTickets(remaining);
    this.deps.setTotalCount(Math.max(remaining.length, this.deps.getTotalCount() - removed));
    this.pushTickets();
  }

  pushTickets(): void {
    const tickets = this.deps.getTickets();
    const state = this.deps.context.store.getState();
    const settings = this.deps.getSettings();
    const assignees = this.collectKnownAssignees(this.deps.getResolvedProject()?.id);
    const buildNodeOptions = {
      metadata: state.metadataOptions,
      assignees,
    };
    const overlayTickets = tickets.map((ticket) => applyTicketOverlay(ticket, buildNodeOptions));
    const filtered = applyTicketFilters(overlayTickets, { ...settings.filters, subjectQuery: "" });
    const sorted = applyTicketSort(filtered, settings.sort);
    if (this.search?.directId !== undefined) {
      const directId = this.search.directId;
      sorted.sort((a, b) => Number(b.id === directId) - Number(a.id === directId));
    }
    const nodes = this.search
      ? sorted.flatMap(ticket => buildTicketDashboardNodes([ticket], buildNodeOptions))
      : buildTicketDashboardNodes(sorted, buildNodeOptions);
    const globalStatuses = state.metadataOptions.statuses;
    const selectedTicket = state.selectedTicketId === undefined
      ? undefined
      : tickets.find((ticket) => ticket.id === state.selectedTicketId);
    this.deps.context.store.update({
      tickets: nodes,
      totalTicketCount: this.deps.getTotalCount(),
      loadedTicketCount: tickets.length,
      hasMoreTickets: this.hasMoreTickets(),
      ticketFilterOptions: {
        assignees,
        statuses: globalStatuses,
      },
      ...(state.selectedTicketId === undefined
        ? {}
        : selectedTicket
          ? { selectedTicket: buildTicketDetail(selectedTicket, tickets) }
          : {
            selectedTicketId: undefined,
            selectedTicket: undefined,
            workPanel: state.workPanel?.mode === "detail" ? undefined : state.workPanel,
            comments: {
              ...state.comments,
              ticketId: undefined,
              selectedCommentId: undefined,
              selectedCommentUri: undefined,
              items: [],
              loading: false,
              error: undefined,
            },
          }),
    });
  }

  private hasMoreTickets(): boolean {
    if (needsLocalEditingOnly(this.quickFilters, this.deps.getSettings().filters.syncFilter)) {
      return false;
    }
    if (this.search) {
      return [this.search.subject, this.search.description, this.search.tracker, this.search.assignee]
        .some(page => page !== undefined && page.total !== undefined && page.offset < page.total);
    }
    const offset = this.projectIssueOffset ?? this.deps.getTickets().length;
    const total = this.deps.getTotalCount();
    return offset < total && offset + this.ensuredOnlyIds.size < total;
  }

  private get listIssues(): typeof fetchIssues {
    return this.deps.listIssues ?? fetchIssues;
  }

}
