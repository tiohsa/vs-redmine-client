export const unsyncedStyles = {
  base: String.raw`/* Unsynced */
#unsynced-panel { display: flex; flex: 1 1 auto; min-width: 0; min-height: 0; flex-direction: column; gap: 8px; overflow-y: auto; padding: 12px 12px 18px; }
.unsynced-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.panel-title { margin: 0; color: var(--app-text); font-size: 12px; line-height: 1.25; }
.panel-subtitle { margin: 3px 0 0; color: var(--app-text-readable-muted); font-size: var(--app-font-caption); }
.unsynced-summary { display: flex; flex-wrap: wrap; gap: 6px; }
.summary-badge { display: inline-flex; align-items: center; gap: 5px; padding: 3px 7px; border: 1px solid var(--app-border-subtle); border-radius: var(--app-radius-pill); background: var(--app-surface-raised); color: var(--app-text-secondary); font-size: var(--app-font-label); font-weight: 600; }
.summary-badge strong { color: var(--app-text); font-variant-numeric: tabular-nums; }
.unsynced-bulk-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 5px 8px; border: 1px solid var(--app-border-subtle); border-radius: 2px; background: var(--app-surface-raised); }
.unsynced-select-all { display: inline-flex; align-items: center; gap: 5px; color: var(--app-text-secondary); font-size: var(--app-font-caption); white-space: nowrap; cursor: pointer; }
.unsynced-selected-count { color: var(--app-text-secondary); font-size: var(--app-font-caption); font-variant-numeric: tabular-nums; }
.unsynced-bulk-actions { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }
.unsynced-bulk-actions .btn { min-height: 24px; padding: 2px 8px; font-size: var(--app-font-caption); }
.operation-feedback { padding: 8px 10px; border: 1px solid var(--app-border); border-radius: 2px; background: var(--app-surface-raised); color: var(--app-text); font-size: var(--app-font-caption); overflow-wrap: anywhere; }
.operation-feedback.success { border-color: var(--app-success); }
.operation-feedback.warning { border-color: var(--app-warning); }
.operation-feedback.error { border-color: var(--app-danger); color: var(--app-danger); }
#unsynced-list { display: flex; flex-direction: column; gap: 4px; }
.unsynced-card { display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto; align-items: center; gap: 6px; min-width: 0; padding: 5px 8px; border: 1px solid var(--app-border); border-radius: 2px; background: var(--app-surface-raised); }
.unsynced-card.unsynced-card-local { grid-template-columns: auto minmax(0, 1fr) auto; }
.unsynced-card-local[data-related-ticket] { border-left: 2px solid var(--app-accent); }
.unsynced-select { margin: 0; flex: 0 0 auto; cursor: pointer; }
.unsynced-select:disabled { cursor: default; }
.unsynced-local-select { display: inline-flex; align-items: center; }
.unsynced-kind-tag { display: inline-block; margin-right: 4px; padding: 0 4px; border: 1px solid var(--app-border-subtle); border-radius: 2px; color: var(--app-text-secondary); font-size: var(--app-font-label); font-weight: 600; }
.unsynced-kind-label { align-self: start; padding: 3px 7px; border: 1px solid var(--app-border-subtle); border-radius: var(--app-radius-pill); color: var(--app-text-secondary); font-size: var(--app-font-label); font-weight: 700; white-space: nowrap; }
.unsynced-body { min-width: 0; overflow: hidden; }
.unsynced-label { overflow: hidden; color: var(--app-text); font-size: var(--app-font-body); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.unsynced-detail { margin-top: 3px; overflow-wrap: anywhere; color: var(--app-text-secondary); font-size: var(--app-font-caption); }
.unsynced-state { display: inline-flex; align-items: center; flex: 0 0 auto; }
#unsynced-list .unsynced-state .badge { padding: 2px 5px; gap: 0; min-width: 20px; justify-content: center; }
#unsynced-list .unsynced-state .badge > span:not(.badge-icon) { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.unsynced-actions { display: flex; flex-wrap: nowrap; align-items: center; justify-content: flex-end; gap: 3px; flex: 0 0 auto; }
.unsynced-icon-btn { min-width: 24px; min-height: 24px; padding: 2px 5px; display: inline-flex; align-items: center; justify-content: center; }
.unsynced-group-title { margin: 6px 0 2px; font-size: var(--app-font-caption); color: var(--app-text-secondary); }
.btn-danger { color: var(--app-danger); }
.unsynced-card:focus { outline: 2px solid var(--app-focus); outline-offset: -2px; }
.project-group-label { padding: 6px 8px; font-size: var(--app-font-caption); color: var(--app-text-secondary); font-weight: 600; }
#abandoned-list { display: flex; flex-direction: column; gap: 8px; }
#abandoned-list .unsynced-card { grid-template-columns: max-content minmax(0, 1fr); padding: 10px 12px; gap: 10px; }
#abandoned-list .unsynced-label { white-space: normal; overflow: visible; }
#abandoned-list pre { max-height: 240px; overflow: auto; white-space: pre-wrap; }

`,
  compactCards: String.raw`.unsynced-header { align-items:center; }
.unsynced-card { gap:5px; padding:4px 7px; border-radius:2px; box-shadow:none; }
#unsynced-list { gap:3px; }
.unsynced-group-title { margin:6px 0 2px; font-size: var(--app-font-caption); color:var(--app-text-secondary); }
.unsynced-kind-label { border:0; padding:0; }
.unsynced-icon-btn { min-width:22px; min-height:22px; padding:1px 4px; }
`,
};