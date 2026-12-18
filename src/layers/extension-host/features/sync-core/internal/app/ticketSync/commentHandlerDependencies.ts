import { getIssueDetail, updateIssue } from "../../../../redmine-api";
import { addComment, updateComment } from "../../../../redmine-api";
import { getCurrentUserId } from "../../../../redmine-api";
import { uploadFileAttachment } from "../../../../redmine-api";
import { type CommentSaveDependencies } from "../../views/commentSaveSync";

export const defaultCommentDeps: CommentSaveDependencies = {
  addComment,
  updateComment,
  updateIssue,
  getIssueDetail,
  getCurrentUserId,
  uploadFile: uploadFileAttachment,
};
