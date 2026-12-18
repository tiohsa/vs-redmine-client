import * as assert from "assert";
import {
  resetTicketEditorDefaults,
  updateTicketEditorDefaultField,
} from "../layers/extension-host/features/ticket-workspace";
import { buildNewChildTicketDraftContent, buildNewTicketDraftContent } from "../layers/extension-host/features/sync-core";
import { resolveRelativeDateDefault } from "../layers/extension-host/features/ticket-workspace";

suite("Ticket editor defaults application", () => {
  teardown(() => {
    resetTicketEditorDefaults();
  });

  test("applies defaults to new ticket draft content", () => {
    updateTicketEditorDefaultField("subject", "Default subject");
    updateTicketEditorDefaultField("description", "Default description");
    updateTicketEditorDefaultField("tracker", "Task");
    updateTicketEditorDefaultField("priority", "High");
    updateTicketEditorDefaultField("status", "New");
    updateTicketEditorDefaultField("start_date", "0");
    updateTicketEditorDefaultField("due_date", "+7");

    const expectedStartDate = resolveRelativeDateDefault("0");
    const expectedDueDate = resolveRelativeDateDefault("+7");

    const content = buildNewTicketDraftContent();
    assert.deepStrictEqual(content, {
      subject: "Default subject",
      description: "Default description",
      metadata: {
        tracker: "Task",
        priority: "High",
        status: "New",
        start_date: expectedStartDate,
        due_date: expectedDueDate,
        children: [],
      },
      controlFields: {
        mode: "new-ticket",
        issue_id: null,
      },
    });
  });

  test("uses empty defaults when no defaults are defined", () => {
    resetTicketEditorDefaults();

    const content = buildNewTicketDraftContent();
    assert.deepStrictEqual(content, {
      subject: "",
      description: "",
      metadata: {
        tracker: "",
        priority: "",
        status: "",
        start_date: "",
        due_date: "",
        children: [],
      },
      controlFields: {
        mode: "new-ticket",
        issue_id: null,
      },
    });
  });

  test("applies parent metadata to child ticket draft content", () => {
    const content = buildNewChildTicketDraftContent({
      id: 123,
      subject: "Parent",
      projectId: 10,
      trackerName: "Bug",
      priorityName: "High",
      statusName: "In Progress",
      dueDate: "2025-12-24",
    });

    assert.strictEqual(content.metadata.parent, 123);
    assert.strictEqual(content.metadata.tracker, "Bug");
    assert.strictEqual(content.metadata.priority, "High");
    assert.strictEqual(content.metadata.status, "In Progress");
    assert.strictEqual(content.metadata.due_date, "2025-12-24");
  });
});
