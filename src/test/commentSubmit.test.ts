import * as assert from "assert";
import { buildAddCommentPayload } from "../layers/extension-host/features/redmine-api";

suite("Comment submission payload", () => {
  test("builds payload with notes", () => {
    const payload = buildAddCommentPayload("Note");

    assert.deepStrictEqual(payload, {
      issue: {
        notes: "Note",
      },
    });
  });
});
