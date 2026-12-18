import { uploadFileAttachment } from "../../../../redmine-api";
import {
  createIssue,
  deleteIssue,
  getIssueDetail,
  listIssuePriorities,
  listIssueStatuses,
  listTrackers,
  updateIssue,
} from "../../../../redmine-api";
import { getProjectTrackers, listProjectMembers } from "../../../../redmine-api";
import { searchUsers } from "../../../../redmine-api";
import { applyEditorContent } from "../ticketPreview";
import type { TicketCreateDependencies, TicketReloadDependencies, TicketSaveDependencies } from "./types";

export const defaultDeps: TicketSaveDependencies = {
  getIssueDetail,
  updateIssue,
  createIssue,
  deleteIssue,
  listIssueStatuses,
  listTrackers,
  listIssuePriorities,
  searchUsers,
  uploadFile: uploadFileAttachment,
  getProjectTrackers,
  listProjectMembers,
};

export const defaultCreateDeps: TicketCreateDependencies = {
  getIssueDetail,
  createIssue,
  deleteIssue,
  listIssueStatuses,
  listTrackers,
  listIssuePriorities,
  searchUsers,
  uploadFile: uploadFileAttachment,
  getProjectTrackers,
  listProjectMembers,
};

export const defaultReloadDeps: TicketReloadDependencies = {
  getIssueDetail,
  applyEditorContent,
};
