export {
  buildUpdatedProjectIdEdit,
  parseTicketProjectFrontmatter,
  type ParsedProjectFrontmatter,
  type ProjectIdEditOperation,
} from "./internal/frontmatterProjectEdit";
export {
  changeTicketProject,
  type ChangeTicketProjectDeps,
  type ChangeTicketProjectResult,
  type ProjectOption,
  type ProjectQuickPickItem,
  type TicketProjectDocument,
} from "./internal/changeTicketProjectService";
