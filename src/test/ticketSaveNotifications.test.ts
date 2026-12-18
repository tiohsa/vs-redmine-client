import * as assert from "assert";
import { getSaveNotification } from "../layers/extension-host/features/sync-core";

suite("Ticket save notifications", () => {
  test("returns no notification for no_change", () => {
    const notification = getSaveNotification({
      status: "no_change",
      message: "No changes",
    });

    assert.strictEqual(notification, undefined);
  });

  test("maps success to info", () => {
    const notification = getSaveNotification({
      status: "success",
      message: "Updated",
    });

    assert.deepStrictEqual(notification, {
      type: "info",
      message: "Updated",
    });
  });

  test("maps merged to its save-required message", () => {
    const notification = getSaveNotification({
      status: "merged",
      message: "Review and save to sync.",
    });

    assert.deepStrictEqual(notification, {
      type: "info",
      message: "Review and save to sync.",
    });
  });

  test("maps conflict to warning", () => {
    const notification = getSaveNotification({
      status: "conflict",
      message: "Conflict",
    });

    assert.deepStrictEqual(notification, {
      type: "warning",
      message: "Remote changes detected. Refresh before saving.",
    });
  });

  test("maps upload failures to warning", () => {
    const notification = getSaveNotification({
      status: "success",
      message: "Updated",
      uploadSummary: {
        permissionDenied: false,
        failures: [{ path: "./bad.png", reason: "Missing file" }],
      },
    });

    assert.deepStrictEqual(notification, {
      type: "warning",
      message: "Saved with upload failures. Failed images: ./bad.png.",
    });
  });
});
