/** Dashboard の同じ操作には、静的 HTML と動的描画で共通のアイコンを使う。 */
export const dashboardActionPaths = {
  browser: "M14 3h7v7M21 3 10 14M10 3H3v18h18v-7",
  delete: "M4 6h16M9 6V4h6v2m-9 0 1 14h10l1-14M10 10v7m4-7v7",
  abandon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM5.6 5.6l12.8 12.8",
  cancel: "M6 6l12 12M18 6 6 18",
  open: "M3 7V5h6l2 3h10v12H3V7Z",
  comment: "M4 4h16v13H9l-5 4V4Z",
  sync: "M20 8a8 8 0 0 0-14-2L3 9m0-6v6h6M4 16a8 8 0 0 0 14 2l3-3m0 6v-6h-6",
  refresh: "M20 8a8 8 0 1 0 0 8M20 3v5h-5",
  child: "M12 5v14M5 12h14",
  includeChildren: "M5 5h6v4H5V5Zm8 4h6v4h-6V9Zm0 6h6v4h-6v-4ZM8 9v8h5m-5-6h5",
  filter: "M4 6h16M7 12h10M10 18h4",
  layout: "M3 4h18v16H3V4Zm8 0v16",
  density: "M4 6h16M4 12h16M4 18h10",
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  calendar: "M4 7h16v13H4V7Zm4-3v4m8-4v4M4 11h16",
  json: "M9 4c-2 0-3 1-3 3v3c0 1-1 2-2 2 1 0 2 1 2 2v3c0 2 1 3 3 3m6-16c2 0 3 1 3 3v3c0 1 1 2 2 2-1 0-2 1-2 2v3c0 2-1 3-3 3",
  chevronDown: "m6 9 6 6 6-6",
  chevronRight: "m9 6 6 6-6 6",
} as const;

export const dashboardActionIcon = (name: keyof typeof dashboardActionPaths): string =>
  `<svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${dashboardActionPaths[name]}"/></svg>`;
