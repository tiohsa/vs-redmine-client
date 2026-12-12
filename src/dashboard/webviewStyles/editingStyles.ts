export const editingStyles = String.raw`/* Editing */
#editing-panel { display: flex; flex: 1 1 auto; min-width: 0; min-height: 0; flex-direction: column; gap: 8px; overflow-y: auto; padding: 10px 12px 18px; }
.editing-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.editing-filter-bar { display: flex; flex-wrap: wrap; gap: 4px; }
#editing-list { display: flex; flex-direction: column; gap: 4px; }
.editing-card { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 8px; min-width: 0; padding: 6px 8px; border: 1px solid var(--app-border); border-radius: 2px; background: var(--app-surface-raised); cursor: pointer; }
.editing-card:hover { background: var(--app-surface-hover); }
.editing-card:focus-visible { outline: 2px solid var(--app-focus); outline-offset: -2px; }
.editing-kind-tag { display: inline-flex; align-items: center; padding: 1px 6px; border: 1px solid var(--app-border-subtle); border-radius: 2px; font-size: var(--app-font-label); font-weight: 700; white-space: nowrap; }
.editing-kind-ticket { border-color: color-mix(in srgb, var(--vscode-charts-blue, var(--app-accent)) 45%, transparent); background: color-mix(in srgb, var(--vscode-charts-blue, var(--app-accent)) 14%, transparent); color: var(--vscode-charts-blue, var(--app-accent)); }
.editing-kind-new-ticket { border-color: color-mix(in srgb, var(--vscode-charts-green, var(--app-success)) 45%, transparent); background: color-mix(in srgb, var(--vscode-charts-green, var(--app-success)) 14%, transparent); color: var(--vscode-charts-green, var(--app-success)); }
.editing-kind-comment { border-color: color-mix(in srgb, var(--vscode-charts-orange, var(--app-warning)) 45%, transparent); background: color-mix(in srgb, var(--vscode-charts-orange, var(--app-warning)) 14%, transparent); color: var(--vscode-charts-orange, var(--app-warning)); }
.editing-body { min-width: 0; overflow: hidden; }
.editing-label { overflow: hidden; color: var(--app-text); font-size: var(--app-font-body); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.editing-detail { margin-top: 2px; overflow: hidden; color: var(--app-text-secondary); font-size: var(--app-font-caption); text-overflow: ellipsis; white-space: nowrap; }
.tab-badge-editing { background-color: color-mix(in srgb, var(--vscode-charts-blue, var(--app-accent)) 22%, transparent); color: var(--vscode-charts-blue, var(--app-accent)); }
body.vscode-high-contrast .editing-card,
body.vscode-high-contrast-light .editing-card { border-color: var(--vscode-contrastBorder, var(--app-border)); box-shadow: none; }
body.vscode-high-contrast .editing-kind-tag,
body.vscode-high-contrast-light .editing-kind-tag { border-color: var(--vscode-contrastBorder, var(--app-border)); background: transparent; color: var(--app-text); }
@media (forced-colors: active) {
  .editing-card { border-color: CanvasText; }
  .editing-card:focus-visible { outline: 2px solid Highlight; outline-offset: -2px; }
  .editing-kind-tag { border-color: CanvasText; background: Canvas; color: CanvasText; }
}
`;
