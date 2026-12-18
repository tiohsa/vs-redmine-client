import { dashboardActionIcon } from "./dashboardActionIcons";
import type { DashboardStrings } from "../../../../../contracts/dashboardStrings";
import { dashboardStyles } from "./dashboardStyles";
import { dashboardWebviewScript } from "./dashboardWebviewScript";

/** Dashboard Webview HTML を生成する */
export const buildDashboardHtml = (nonce: string, strings: DashboardStrings): string => `<!DOCTYPE html>
<html lang="${strings.language.replace(/[^a-zA-Z0-9-]/g, '') || 'en'}">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style nonce="${nonce}">
${dashboardStyles}
</style>
</head>
<body>
<header id="header" class="dashboard-header">
  <div id="header-row" class="header-row">
    <div class="project-field" id="project-picker"><span class="sr-only" id="project-select-control-label">${strings.selectProjectTitle}</span><button class="project-select-trigger" id="project-select-trigger" type="button" title="${strings.selectProjectTitle}" aria-labelledby="project-select-control-label project-select-label" aria-haspopup="dialog" aria-expanded="false" aria-controls="project-picker-popup"><span class="project-select-label" id="project-select-label">${strings.selectProjectPlaceholder}</span><span class="project-select-chevron" aria-hidden="true">▾</span></button><section class="project-picker-popup" id="project-picker-popup" role="dialog" aria-labelledby="project-picker-title" hidden><h2 class="sr-only" id="project-picker-title">${strings.selectProjectTitle}</h2><div class="project-search-control"><input class="project-search-input" id="project-search-input" type="text" role="combobox" aria-label="${strings.projectSearchPlaceholder}" aria-autocomplete="list" aria-expanded="false" aria-controls="project-listbox" placeholder="${strings.projectSearchPlaceholder}" autocomplete="off"><button class="project-search-clear" id="project-search-clear-btn" type="button" title="${strings.clearProjectSearch}" aria-label="${strings.clearProjectSearch}" hidden>×</button></div><p class="project-search-empty" id="project-search-empty" role="status" hidden>${strings.noMatchingProjects}</p><div class="project-listbox" id="project-listbox" role="listbox" tabindex="-1" aria-label="${strings.selectProjectTitle}"></div></section></div>
    <label class="toggle-children"><button id="include-children" class="toggle-children-btn" type="button" aria-pressed="false" title="${strings.includeChildren}" aria-label="${strings.includeChildren}">${dashboardActionIcon("includeChildren")}</button></label>
  </div>
</header>
<div id="tabs" role="tablist" aria-label="${strings.dashboardTitle}">
  <button class="tab active" id="tab-tickets" role="tab" aria-selected="true" aria-controls="panel-tickets" data-tab="tickets" tabindex="0" type="button">${strings.tabTickets} <span class="tab-badge" id="tickets-badge" aria-label="0">0</span></button>
  <button class="tab" id="tab-unsynced" role="tab" aria-selected="false" aria-controls="panel-unsynced" data-tab="unsynced" tabindex="-1" type="button">${strings.tabUnsynced} <span class="tab-badge tab-badge-unsynced hidden" id="unsynced-badge" aria-label="0">0</span></button>
  <button class="tab" id="tab-editing" role="tab" aria-selected="false" aria-controls="panel-editing" data-tab="editing" tabindex="-1" type="button">${strings.tabEditing} <span class="tab-badge tab-badge-editing hidden" id="editing-badge" aria-label="0">0</span></button>
  <button class="tab" id="tab-settings" role="tab" aria-selected="false" aria-controls="panel-settings" data-tab="settings" tabindex="-1" type="button">${strings.tabSettings}</button>
</div>
<main id="content">
  <section class="tab-panel active" id="panel-tickets" role="tabpanel" aria-labelledby="tab-tickets">
    <div class="tickets-layout">
      <div class="tickets-master">
        <div id="filter-bar"><div id="search-row"><div class="search-box"><label class="sr-only" for="search-input">${strings.searchPlaceholder}</label><svg class="action-icon search-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></svg><input id="search-input" type="text" role="searchbox" placeholder="${strings.searchPlaceholder}" autocomplete="off"><button id="search-clear-btn" class="search-clear-btn hidden" type="button" title="${strings.clearSearch}" aria-label="${strings.clearSearch}">×</button></div><button class="filter-tool-btn" id="advanced-filters-btn" aria-haspopup="dialog" type="button" title="${strings.advancedFilters}" aria-label="${strings.advancedFilters}">${dashboardActionIcon("filter")}<span id="advanced-filter-count" class="tool-count hidden"></span></button><div class="layout-control"><button class="filter-tool-btn" id="layout-btn" type="button" aria-expanded="false" aria-controls="layout-popover" title="${strings.layoutModeLabel}" aria-label="${strings.layoutModeLabel}">${dashboardActionIcon("layout")}</button></div></div><div class="quick-filter-bar"><div class="quick-filter-row" role="group" aria-label="${strings.quickFiltersLabel}"><button class="quick-filter" data-quick-filter="mine" aria-pressed="false" type="button">${strings.quickMyIssues}</button><button class="quick-filter" data-quick-filter="open" aria-pressed="false" type="button">${strings.quickOpen}</button><button class="quick-filter" data-quick-filter="overdue" aria-pressed="false" type="button">${strings.quickOverdue}</button><button class="quick-filter" data-quick-filter="high" aria-pressed="false" type="button">${strings.quickHighPriority}</button></div><span id="ticket-count" class="ticket-count" role="status" tabindex="-1"></span></div><div id="filter-chips" aria-live="polite"></div></div>
        <div id="ticket-scroll"><div id="ticket-list" role="list" aria-label="${strings.tabTickets}"></div><div id="load-more-error" class="state-msg error-msg hidden" role="alert"></div><button id="load-more-row" class="load-more-row hidden" type="button"></button></div>
      </div>
      <div id="detail-resize-handle" class="detail-resize-handle" role="separator" aria-orientation="horizontal" aria-controls="ticket-detail-card" aria-label="${strings.resizeCommentPanel}" title="${strings.resizeCommentPanel}" aria-valuemin="15" aria-valuemax="85" aria-valuenow="48" tabindex="0"></div>
      <div class="tickets-detail"><div id="ticket-detail-empty" class="state-msg">${strings.selectTicketHint}</div><div id="ticket-detail-card" class="ticket-work-panel ticket-detail-card hidden"></div></div>
    </div>
  </section>
  <section class="tab-panel" id="panel-unsynced" role="tabpanel" aria-labelledby="tab-unsynced" hidden>
    <div id="unsynced-panel"><div class="unsynced-header"><h2 class="panel-title" id="unsynced-count-label" aria-live="polite"></h2><button id="sync-all-btn" class="btn btn-primary hidden" type="button">${dashboardActionIcon("sync")}<span>${strings.syncAllBtn}</span></button></div><div id="unsynced-summary" class="unsynced-summary" aria-live="polite"></div><div id="unsynced-bulk-bar" class="unsynced-bulk-bar hidden" role="toolbar" aria-label="${strings.tabUnsynced}"><label class="unsynced-select-all"><input id="unsynced-select-all" type="checkbox"><span>${strings.selectAllUnsynced}</span></label><span id="unsynced-selected-count" class="unsynced-selected-count" aria-live="polite"></span><div class="unsynced-bulk-actions"><button id="sync-selected-btn" class="btn btn-primary" type="button" disabled>${dashboardActionIcon("sync")}<span>${strings.syncSelectedBtn}</span></button><button id="discard-selected-btn" class="btn btn-secondary btn-danger" type="button" disabled>${dashboardActionIcon("delete")}<span>${strings.discardSelectedBtn}</span></button></div></div><div id="unsynced-feedback" tabindex="-1" class="operation-feedback hidden" role="status" aria-live="polite"></div><div id="unsynced-list" tabindex="-1" role="list"></div><button id="abandoned-toggle" class="btn btn-secondary hidden" type="button" aria-expanded="false" aria-controls="abandoned-list"></button><button id="forget-all-abandoned-btn" class="btn btn-secondary btn-danger hidden" type="button">${strings.deleteAllAbandonedRecords}</button><div id="abandoned-list" class="hidden" role="list"></div></div>
  </section>
  <section class="tab-panel" id="panel-editing" role="tabpanel" aria-labelledby="tab-editing" hidden>
    <div id="editing-panel"><div class="editing-header"><h2 class="panel-title" id="editing-count-label" aria-live="polite"></h2></div><div id="editing-filter-bar" class="editing-filter-bar" role="group" aria-label="${strings.editingFilterLabel}"><button class="quick-filter editing-filter-btn" data-editing-filter="all" aria-pressed="true" type="button">${strings.editingFilterAll}</button><button class="quick-filter editing-filter-btn" data-editing-filter="ticket" aria-pressed="false" type="button">${strings.editingFilterTicket}</button><button class="quick-filter editing-filter-btn" data-editing-filter="newTicket" aria-pressed="false" type="button">${strings.editingFilterNewTicket}</button><button class="quick-filter editing-filter-btn" data-editing-filter="comment" aria-pressed="false" type="button">${strings.editingFilterComment}</button></div><div id="editing-list" tabindex="-1" role="list"></div></div>
  </section>
  <section class="tab-panel" id="panel-settings" role="tabpanel" aria-labelledby="tab-settings" hidden><div id="settings-panel"><div id="settings-content"></div><div class="settings-footer-actions"><button class="btn btn-secondary settings-json-btn" id="open-settings-json-btn" type="button">${dashboardActionIcon("json")}<span>${strings.openSettingsJson}</span></button><button class="btn btn-secondary settings-reset-btn" id="settings-reset-btn" type="button">${strings.resetSettings}</button></div></div></section>
</main>
<div id="layout-popover" class="layout-popover hidden"><label for="ticket-layout-mode">${strings.layoutModeLabel}</label><select id="ticket-layout-mode" class="layout-mode-select"><option value="auto">${strings.layoutAuto}</option><option value="single">${strings.layoutSingle}</option><option value="split">${strings.layoutSplit}</option></select><label class="detail-focus-option"><input id="detail-focus-toggle" type="checkbox">${strings.detailFocus}</label></div>
<div id="advanced-filter-dialog" class="filter-dialog hidden" role="dialog" aria-modal="true" aria-labelledby="filter-dialog-title"><div class="filter-dialog-card"><div class="filter-dialog-head"><h2 id="filter-dialog-title">${strings.advancedFilters}</h2><button id="filter-dialog-close" class="btn btn-secondary" type="button" aria-label="${strings.closeFilters}">×</button></div><div id="filter-dialog-fields"></div><div class="filter-dialog-actions"><button id="filter-dialog-reset" class="btn btn-secondary" type="button">${strings.resetFilters}</button><button id="filter-dialog-apply" class="btn btn-primary" type="button">${strings.applyFilters}</button></div></div></div>
<div id="toast-area" role="status" aria-live="polite" aria-atomic="true"></div>
<script nonce="${nonce}">window.STRINGS = ${JSON.stringify(strings)};</script>
<script nonce="${nonce}">(function(){
${dashboardWebviewScript}
}());</script>
</body>
</html>`;
