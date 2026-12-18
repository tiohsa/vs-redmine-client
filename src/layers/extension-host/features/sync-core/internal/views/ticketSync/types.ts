import type * as vscode from "vscode";
import { createIssue, deleteIssue, getIssueDetail, listIssuePriorities, listIssueStatuses, listTrackers } from "../../../../redmine-api";
import { getProjectTrackers, listProjectMembers } from "../../../../redmine-api";
import { uploadFileAttachment } from "../../../../redmine-api";
import { searchUsers } from "../../../../redmine-api";

export interface TicketSaveDependencies {
  getIssueDetail: typeof getIssueDetail;
  updateIssue: typeof import("../../../../redmine-api").updateIssue;
  createIssue: typeof createIssue;
  deleteIssue: typeof deleteIssue;
  listIssueStatuses: typeof listIssueStatuses;
  listTrackers: typeof listTrackers;
  listIssuePriorities: typeof listIssuePriorities;
  searchUsers: typeof searchUsers;
  uploadFile: typeof uploadFileAttachment;
  getProjectTrackers?: typeof getProjectTrackers;
  listProjectMembers?: typeof listProjectMembers;
}

export interface TicketCreateDependencies {
  getIssueDetail?: typeof getIssueDetail;
  createIssue: typeof createIssue;
  deleteIssue: typeof deleteIssue;
  listIssueStatuses: typeof listIssueStatuses;
  listTrackers: typeof listTrackers;
  listIssuePriorities: typeof listIssuePriorities;
  searchUsers: typeof searchUsers;
  uploadFile: typeof uploadFileAttachment;
  getProjectTrackers?: typeof getProjectTrackers;
  listProjectMembers?: typeof listProjectMembers;
}

export interface TicketReloadDependencies {
  getIssueDetail: typeof getIssueDetail;
  applyEditorContent: (editor: vscode.TextEditor, nextContent: string) => Promise<void>;
}
