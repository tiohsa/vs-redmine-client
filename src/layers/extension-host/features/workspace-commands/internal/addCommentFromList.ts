import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { getEditorStorageDirectory } from "../../connection";
import { showError } from "../../shared-utils";
import {
  getNewCommentDraftUri,
  registerNewCommentDraft,
} from "../../sync-core";
import { buildUniqueUntitledName, buildUniqueUntitledPath } from "../../ticket-workspace";
import { buildNewCommentDraftFilename } from "../../sync-core";
import { buildCommentCreateFileContent } from "../../ticket-workspace";
import { getConnectionScopeHash, getCurrentConnectionScope } from "../../connection";

const getOpenUntitledNames = (): Set<string> =>
  new Set(
    vscode.workspace.textDocuments
      .filter((doc) => doc.uri.scheme === "untitled")
      .map((doc) => path.posix.basename(doc.uri.path.replace(/\\/g, "/"))),
  );

export const addCommentFromList = async (ticketId?: number): Promise<void> => {
  if (!ticketId) {
    showError(vscode.l10n.t("Select a ticket before adding a comment."));
    return;
  }

  const operationScope = getCurrentConnectionScope();

  const configured = getEditorStorageDirectory();
  const workspacePath =
    configured && path.isAbsolute(configured)
      ? configured
      : vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const filename = buildNewCommentDraftFilename(
    ticketId,
    getConnectionScopeHash(operationScope),
  );
  const targetPath = workspacePath
    ? buildUniqueUntitledPath(workspacePath, filename, fs.existsSync)
    : buildUniqueUntitledName(filename, (candidate) =>
      getOpenUntitledNames().has(candidate),
    );
  const draftUri =
    getNewCommentDraftUri(ticketId) ??
    (workspacePath
      ? vscode.Uri.file(targetPath).with({ scheme: "untitled" })
      : vscode.Uri.parse(`untitled:${targetPath}`));
  const existing = vscode.workspace.textDocuments.find(
    (document) => document.uri.toString() === draftUri.toString(),
  );
  const document = existing ?? (await vscode.workspace.openTextDocument(draftUri));
  const editor = await vscode.window.showTextDocument(document, { preview: false });
  if (document.getText().length === 0) {
    const template = buildCommentCreateFileContent(ticketId);
    await editor.edit((builder) => {
      builder.insert(new vscode.Position(0, 0), template);
    });
    const end = document.positionAt(document.getText().length);
    editor.selection = new vscode.Selection(end, end);
    editor.revealRange(new vscode.Range(end, end));
  }
  registerNewCommentDraft(ticketId, editor, operationScope);
};
