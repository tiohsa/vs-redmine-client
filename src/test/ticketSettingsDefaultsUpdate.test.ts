import * as assert from "assert";
import {
  getTicketEditorDefaults,
  resetTicketEditorDefaults,
  updateTicketEditorDefaultField,
} from "../layers/extension-host/features/ticket-workspace";

suite("Ticket editor defaults update", () => {
  teardown(() => {
    resetTicketEditorDefaults();
  });

  test("updates a single field without clearing others", () => {
    updateTicketEditorDefaultField("subject", "Initial subject");
    updateTicketEditorDefaultField("priority", "Normal");
    updateTicketEditorDefaultField("start_date", "0");
    updateTicketEditorDefaultField("due_date", "+7");
    updateTicketEditorDefaultField("subject", "Updated subject");

    const defaults = getTicketEditorDefaults();
    assert.strictEqual(defaults.subject, "Updated subject");
    assert.strictEqual(defaults.metadata.priority, "Normal");
    assert.strictEqual(defaults.metadata.start_date, "0");
    assert.strictEqual(defaults.metadata.due_date, "+7");
  });
});
