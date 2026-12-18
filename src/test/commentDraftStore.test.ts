import * as assert from "assert";
import {
  clearCommentDrafts,
  getCommentDraft,
  setCommentDraft,
} from "../layers/extension-host/features/ticket-workspace";

suite("Comment draft store", () => {
  teardown(() => {
    clearCommentDrafts();
  });

  test("stores drafts per ticket", () => {
    setCommentDraft(100, "Draft A");
    setCommentDraft(200, "Draft B");

    assert.strictEqual(getCommentDraft(100), "Draft A");
    assert.strictEqual(getCommentDraft(200), "Draft B");
  });

  test("同一ticket IDのコメント下書きを接続先ごとに分離する", () => {
    const scopeA = "https://a.example/redmine/";
    const scopeB = "https://b.example/redmine/";
    setCommentDraft(100, "Draft A", scopeA);
    setCommentDraft(100, "Draft B", scopeB);

    assert.strictEqual(getCommentDraft(100, scopeA), "Draft A");
    assert.strictEqual(getCommentDraft(100, scopeB), "Draft B");
  });
});
