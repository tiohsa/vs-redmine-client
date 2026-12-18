import * as assert from "assert";
import {
  isRelativeDaysValue,
  resolveDefaultDateMetadata,
  resolveRelativeDateDefault,
} from "../layers/extension-host/features/ticket-workspace";

suite("relativeDateDefault", () => {
  const fixedNow = new Date(2026, 11, 9, 23, 45, 0);

  test("resolves relative day offsets using local calendar date", () => {
    assert.strictEqual(resolveRelativeDateDefault("0", fixedNow), "2026-12-09");
    assert.strictEqual(resolveRelativeDateDefault("+7", fixedNow), "2026-12-16");
    assert.strictEqual(resolveRelativeDateDefault("-1", fixedNow), "2026-12-08");
    assert.strictEqual(resolveRelativeDateDefault("30", fixedNow), "2027-01-08");
  });

  test("returns empty string for blank, undefined, or invalid values", () => {
    assert.strictEqual(resolveRelativeDateDefault("", fixedNow), "");
    assert.strictEqual(resolveRelativeDateDefault(undefined, fixedNow), "");
    assert.strictEqual(resolveRelativeDateDefault("abc", fixedNow), "");
    assert.strictEqual(resolveRelativeDateDefault("2026-12-09", fixedNow), "");
    assert.strictEqual(resolveRelativeDateDefault("+1.5", fixedNow), "");
  });

  test("isRelativeDaysValue validates empty string and signed/unsigned integers", () => {
    assert.strictEqual(isRelativeDaysValue(""), true);
    assert.strictEqual(isRelativeDaysValue("0"), true);
    assert.strictEqual(isRelativeDaysValue("+7"), true);
    assert.strictEqual(isRelativeDaysValue("-1"), true);
    assert.strictEqual(isRelativeDaysValue("abc"), false);
    assert.strictEqual(isRelativeDaysValue("2026-12-09"), false);
    assert.strictEqual(isRelativeDaysValue("+1.5"), false);
  });

  test("resolveDefaultDateMetadata resolves both start_date and due_date without mutating input", () => {
    const input = { tracker: "Task", start_date: "0", due_date: "+7" };
    const resolved = resolveDefaultDateMetadata(input, fixedNow);
    assert.deepStrictEqual(resolved, {
      tracker: "Task",
      start_date: "2026-12-09",
      due_date: "2026-12-16",
    });
    assert.strictEqual(input.start_date, "0");
    assert.strictEqual(input.due_date, "+7");
  });
});
