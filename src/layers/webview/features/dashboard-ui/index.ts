export { buildDashboardHtml } from "./internal/dashboardHtml";
export { dashboardStyles } from "./internal/dashboardStyles";
export { dashboardWebviewScript } from "./internal/dashboardWebviewScript";
export { dashboardActionIcon, dashboardActionPaths } from "./internal/dashboardActionIcons";
export {
  DEFAULT_DETAIL_HEIGHT_PERCENT,
  MIN_DETAIL_PANEL_HEIGHT_PX,
  MIN_TICKET_LIST_HEIGHT_PX,
  DETAIL_RESIZE_HANDLE_HEIGHT_PX,
  DETAIL_RESIZE_KEYBOARD_STEP_PERCENT,
  normalizeDetailHeightPercent,
  clampDetailHeightPercent,
  computeDetailResizeAriaValues,
  type DetailHeightBounds,
  type DetailResizeAriaValues,
} from "./internal/detailPanelResize";
