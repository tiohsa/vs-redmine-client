import { addComment, updateComment } from "../../../redmine-api";
import { getIssueDetail, updateIssue } from "../../../redmine-api";
import { getCurrentUserId } from "../../../redmine-api";
import { uploadFileAttachment } from "../../../redmine-api";

export interface CommentSaveDependencies {
  addComment: typeof addComment;
  updateComment: typeof updateComment;
  updateIssue: typeof updateIssue;
  getIssueDetail: typeof getIssueDetail;
  getCurrentUserId: typeof getCurrentUserId;
  uploadFile: typeof uploadFileAttachment;
}

export const defaultCommentSaveDeps: CommentSaveDependencies = {
  addComment,
  updateComment,
  updateIssue,
  getIssueDetail,
  getCurrentUserId,
  uploadFile: uploadFileAttachment,
};
