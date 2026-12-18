import * as assert from "assert";
import * as vscode from "vscode";
import {
  clearRegistry,
  registerNewTicketDraft,
  removeTicketEditorByUri,
} from "../layers/extension-host/features/sync-core";
import { buildTicketEditorContent } from "../layers/extension-host/features/sync-core";
import { buildIssueMetadataFixture } from "./helpers/ticketMetadataFixtures";
import { clearTicketDrafts } from "../layers/extension-host/features/sync-core";

const buildNewTicketText = (): string =>
  buildTicketEditorContent({
    subject: "Draft",
    description: "Body",
    metadata: buildIssueMetadataFixture(),
    controlFields: { mode: "new-ticket", issue_id: null },
  });


const makeEditorWith = (uri: vscode.Uri, text: string): vscode.TextEditor => {
  const document = { uri, getText: () => text } as vscode.TextDocument;
  return { document } as vscode.TextEditor;
};

suite("openNewTicketDraft – reuse prevention after sync", () => {
  setup(() => {
    clearRegistry();
    clearTicketDrafts();
  });

  teardown(() => {
    clearRegistry();
    clearTicketDrafts();
  });

  test("removeTicketEditorByUri cleans up NEW_TICKET_DRAFT_ID entry", () => {
    const uri = vscode.Uri.parse("untitled:redmine-client-new-ticket.md");
    const editor = makeEditorWith(uri, buildNewTicketText());
    registerNewTicketDraft(editor);

    removeTicketEditorByUri(uri);

    const { getNewTicketDraftUri } = require("../layers/extension-host/features/sync-core") as typeof import("../layers/extension-host/features/sync-core");
    assert.strictEqual(
      getNewTicketDraftUri(),
      undefined,
      "registry entry should be removed after removeTicketEditorByUri",
    );
  });

  test("after syncUnsyncedFile-style registration, getNewTicketDraftUri returns undefined", () => {
    const uri = vscode.Uri.parse("untitled:redmine-client-new-ticket.md");
    const editor = makeEditorWith(uri, buildNewTicketText());
    const document = editor.document;

    registerNewTicketDraft(editor);

    // Simulate syncUnsyncedFile: clean up old entry, register with new ticketId
    removeTicketEditorByUri(uri);
    const { registerTicketDocument, getNewTicketDraftUri } = require("../layers/extension-host/features/sync-core") as typeof import("../layers/extension-host/features/sync-core");
    registerTicketDocument(12345, document, "ticket", 5);

    assert.strictEqual(
      getNewTicketDraftUri(),
      undefined,
      "getNewTicketDraftUri should be undefined after registry cleanup",
    );
  });

  test("without removeTicketEditorByUri, unresolved legacy URI is not reused", () => {
    const uri = vscode.Uri.parse("untitled:redmine-client-new-ticket-stale.md");
    const editor = makeEditorWith(uri, buildNewTicketText());
    const document = editor.document;

    registerNewTicketDraft(editor);

    // Without cleanup (old behavior)
    const { registerTicketDocument, getNewTicketDraftUri } = require("../layers/extension-host/features/sync-core") as typeof import("../layers/extension-host/features/sync-core");
    registerTicketDocument(99999, document, "ticket", 5);

    // The URI is no longer eligible for the current connection after the
    // document is registered as a different editor record.
    const result = getNewTicketDraftUri();
    assert.strictEqual(result, undefined);
  });
});
