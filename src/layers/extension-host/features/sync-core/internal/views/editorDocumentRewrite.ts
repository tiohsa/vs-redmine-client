import * as vscode from "vscode";
import { parseTicketEditorContent, buildTicketEditorContent, TicketEditorContent } from "./ticketEditorContent";
import { withRegisteredTicketControlFields } from "./ticketControlFields";
import { suppressSaveSync, releaseSaveSync } from "../../../ticket-workspace";
import { applyEditorContent } from "./ticketPreview";
import type {
  DocumentApplyResult,
  DocumentFreshnessExpectation,
} from "../app/ticketSync/ports";

const FALLBACK_METADATA = {
  tracker: "",
  priority: "",
  status: "",
  due_date: "",
  children: [] as string[],
};

export const buildRegisteredDocumentContent = (
  currentContent: string,
  createdId: number,
  projectId?: number,
  replacement?: TicketEditorContent,
): string => {
  const parsed = parseTicketEditorContent(currentContent, {
    allowMissingMetadata: true,
    fallbackMetadata: FALLBACK_METADATA,
    allowMissingSubject: true,
  });
  const newControlFields = withRegisteredTicketControlFields(
    parsed.controlFields ?? {},
    createdId,
    projectId,
  );
  return buildTicketEditorContent({
    ...(replacement ?? parsed),
    metadata: replacement?.metadata ?? parsed.metadata,
    layout: replacement?.layout ?? parsed.layout,
    metadataBlock: replacement?.metadataBlock ?? "present",
    controlFields: newControlFields,
  });
};

const isAlreadyApplied = (
  currentContent: string,
  createdId: number,
  projectId?: number,
  replacement?: TicketEditorContent,
): boolean => {
  if (!replacement) {
    return false;
  }
  try {
    const parsed = parseTicketEditorContent(currentContent, {
      allowMissingMetadata: true,
      fallbackMetadata: FALLBACK_METADATA,
      allowMissingSubject: true,
    });
    if (parsed.subject !== replacement.subject) {
      return false;
    }
    if (parsed.description !== replacement.description) {
      return false;
    }
    const control = parsed.controlFields ?? {};
    if (control.issue_id !== createdId && (control as any).ticket_id !== createdId) {
      return false;
    }
    if (projectId !== undefined && control.project_id !== undefined && control.project_id !== projectId) {
      return false;
    }
    if (replacement.metadata) {
      const m1 = parsed.metadata ?? {};
      const m2 = replacement.metadata;
      if (
        (m1.tracker ?? "") !== (m2.tracker ?? "") ||
        (m1.status ?? "") !== (m2.status ?? "") ||
        (m1.priority ?? "") !== (m2.priority ?? "") ||
        (m1.due_date ?? "") !== (m2.due_date ?? "")
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
};

export type RewriteDocumentDeps = {
  textDocuments?: vscode.TextDocument[];
  textEditors?: vscode.TextEditor[];
  saveDocument?: (document: vscode.TextDocument) => Promise<boolean>;
};

export const compareAndRewriteDocumentWithRegisteredFields = async (input: {
  documentUri: string;
  ticketId: number;
  deps?: RewriteDocumentDeps;
  projectId?: number;
  replacement: TicketEditorContent;
  expected: DocumentFreshnessExpectation;
}): Promise<DocumentApplyResult> => {
  const deps = input.deps ?? {};
  const textDocuments = deps.textDocuments ?? vscode.workspace.textDocuments;
  const textEditors = deps.textEditors ?? vscode.window.visibleTextEditors;
  const saveDocument = deps.saveDocument ?? ((target: vscode.TextDocument) => target.save());
  const document = textDocuments.find((doc) => doc.uri.toString() === input.documentUri);

  if (document) {
    // VS Code は挿入した本文を文書の改行形式へ変換する。保存済みの
    // LF snapshot も同じ形式へ揃え、改行以外の変更は従来どおり拒否する。
    const eol = document.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n";
    const toDocumentEol = (content: string): string => content.replace(/\r?\n/g, eol);
    const expectedContent = toDocumentEol(input.expected.content);
    let targetFromExpected: string;
    let targetFromCurrent: string;
    try {
      targetFromExpected = toDocumentEol(buildRegisteredDocumentContent(
        expectedContent,
        input.ticketId,
        input.projectId,
        input.replacement,
      ));
      targetFromCurrent = toDocumentEol(buildRegisteredDocumentContent(
        document.getText(),
        input.ticketId,
        input.projectId,
        input.replacement,
      ));
    } catch {
      return { kind: "write_failed" };
    }

    // Already applied in a previous run (INV-F06, T-F10)
    if (
      document.getText() === targetFromCurrent ||
      document.getText() === targetFromExpected ||
      isAlreadyApplied(document.getText(), input.ticketId, input.projectId, input.replacement)
    ) {
      return { kind: "applied" };
    }

    if (document.getText() !== expectedContent) {
      return { kind: "stale_source" };
    }
    if (targetFromExpected === expectedContent) {
      return { kind: "applied" };
    }

    const newContent = targetFromExpected;

    suppressSaveSync(input.documentUri);
    try {
      if (document.getText() !== expectedContent) {
        return { kind: "stale_source" };
      }
      const editor = textEditors.find(
        (candidate) => candidate.document.uri.toString() === input.documentUri,
      );
      if (!editor) {
        return { kind: "not_available" };
      }
      const initialVersion = document.version;
      try {
        await applyEditorContent(editor, newContent);
      } catch {
        return document.getText() === expectedContent
          ? { kind: "write_failed" }
          : { kind: "stale_source" };
      }
      if ((initialVersion !== undefined && document.version !== undefined && document.version !== initialVersion + 1) || document.getText() !== newContent) {
        return { kind: "stale_source" };
      }
      if (document.isDirty && !(await saveDocument(document))) {
        return { kind: "save_failed" };
      }
      if (document.getText() !== newContent) {
        return { kind: "stale_source" };
      }
      return { kind: "applied" };
    } finally {
      releaseSaveSync(input.documentUri);
    }
  }

  // VS Code does not provide a versioned compare-and-write for closed files.
  // Defer until the document is open rather than permit a read/write TOCTOU overwrite.
  return { kind: "not_available" };
};
