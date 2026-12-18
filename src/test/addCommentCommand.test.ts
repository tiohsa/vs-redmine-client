import * as assert from "assert";
import * as vscode from "vscode";
import { addCommentForIssue } from "../layers/extension-host/features/workspace-commands";
import { validateComment, getCommentLimitGuidance } from "../layers/extension-host/features/shared-utils";
import { createTempImage } from "./helpers/markdownImageTestUtils";
import { initializeOfflineSyncStore } from "../layers/extension-host/features/sync-core";
import { createTestMemento } from "./helpers/vscodeMemento";

suite("Add comment command", () => {
  setup(() => initializeOfflineSyncStore(createTestMemento()));
  test("uploads images and passes upload tokens", async () => {
    const temp = createTempImage();
    const editor = {
      document: {
        uri: temp.documentUri,
        getText: () => "![img](./image.png)",
      },
    } as unknown as vscode.TextEditor;

    let addedBody: string | undefined;
    let addedUploads: Array<{ token: string; filename: string; content_type: string }> | undefined;

    await addCommentForIssue(
      { issueId: 10 },
      {
        getActiveEditor: () => editor,
        addComment: async (_issueId, body, uploads) => {
          addedBody = body;
          addedUploads = uploads;
        },
        uploadFile: async () => ({
          token: "token",
          filename: "image.png",
          contentType: "image/png",
        }),
        showError: () => undefined,
        showInfo: () => undefined,
        validateComment,
        getCommentLimitGuidance,
        setCommentDraft: () => undefined,
        clearCommentDraft: () => undefined,
        getTicketIdForEditor: () => 10,
        getEditorContentType: () => "comment",
        commentSyncDeps: {
          updateComment: async () => undefined,
          updateIssue: async () => undefined,
          getCurrentUserId: async () => 1,
          getIssueDetail: async () => ({
            ticket: { id: 10, subject: "T", projectId: 1 },
            comments: [{
              id: 50,
              ticketId: 10,
              authorId: 1,
              authorName: "User",
              body: "![img](image.png)",
              editableByCurrentUser: true,
            }],
          }),
        },
      },
    );

    assert.strictEqual(addedBody, "![img](image.png)");
    assert.deepStrictEqual(addedUploads, [
      { token: "token", filename: "image.png", content_type: "image/png" },
    ]);
  });

  test("壊れたcomment-update metadataを新規コメントとして送信しない", async () => {
    const editor = {
      document: {
        uri: vscode.Uri.file("/workspace/redmine-client-comment-update-10-20.md"),
        getText: () => "---\nmode: comment-update\nissue_id: 10\njournal_id: 20\n---\n\n修正本文",
      },
    } as unknown as vscode.TextEditor;
    let addCalls = 0;
    let errorMessage: string | undefined;

    await addCommentForIssue(
      { issueId: 10 },
      {
        getActiveEditor: () => editor,
        addComment: async () => { addCalls++; },
        uploadFile: async () => ({ token: "token", filename: "image.png", contentType: "image/png" }),
        showError: (message) => { errorMessage = message; },
        showInfo: () => undefined,
        validateComment,
        getCommentLimitGuidance,
        setCommentDraft: () => undefined,
        clearCommentDraft: () => undefined,
        getTicketIdForEditor: () => 10,
        getEditorContentType: () => "comment",
      },
    );

    assert.strictEqual(addCalls, 0);
    assert.match(errorMessage ?? "", /metadata is invalid/i);
  });
});
