export const TICKET_SETTINGS_COMMANDS = {
  offlineSyncMode: "redmine-client.configureOfflineSyncMode",
} as const;

export const CONFIGURE_EDITOR_DEFAULTS_COMMAND =
  "redmine-client.configureEditorDefaults";

export const CREATE_TICKET_FROM_MARKDOWN_HEADER_COMMAND =
  "redmine-client.createTicketFromMarkdownHeader";

export const INSERT_REDMINE_TICKET_FRONTMATTER_COMMAND =
  "redmine-client.insertRedmineTicketFrontmatter";

export const CHANGE_TICKET_PROJECT_COMMAND =
  "redmine-client.changeTicketProject";


export const OPEN_IN_BROWSER_COMMAND = "redmine-client.openInBrowser";
export const OPEN_TICKET_IN_BROWSER_COMMAND = "redmine-client.openTicketInBrowser";
export const OPEN_COMMENT_IN_BROWSER_COMMAND = "redmine-client.openCommentInBrowser";
