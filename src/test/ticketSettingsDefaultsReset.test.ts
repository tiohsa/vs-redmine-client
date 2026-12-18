import * as assert from "assert";
import {
  getTicketEditorDefaults,
  resetTicketEditorDefaultFields,
  resetTicketEditorDefaults,
  updateTicketEditorDefaultField,
} from "../layers/extension-host/features/ticket-workspace";

suite("Ticket editor defaults reset", () => {
  teardown(() => {
    resetTicketEditorDefaults();
  });

  test("resets selected fields to blank", () => {
    updateTicketEditorDefaultField("subject", "Default subject");
    updateTicketEditorDefaultField("status", "New");
    updateTicketEditorDefaultField("start_date", "0");
    updateTicketEditorDefaultField("due_date", "+7");

    resetTicketEditorDefaultFields(["subject", "start_date", "due_date"]);

    const defaults = getTicketEditorDefaults();
    assert.strictEqual(defaults.subject, "");
    assert.strictEqual(defaults.metadata.start_date, "");
    assert.strictEqual(defaults.metadata.due_date, "");
    assert.strictEqual(defaults.metadata.status, "New");
  });
});
