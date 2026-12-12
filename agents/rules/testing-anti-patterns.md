---
title: Prevent AI Coding Agent Test Anti-Patterns
impact: CRITICAL
tags:
  - testing
  - quality
  - anti-patterns
---

# テストのアンチパターン防止ルール

テストは実装の内部詳細を写し取るのではなく、`SPEC.md` や機能仕様（[docs/README.md](../../docs/README.md)）・受け入れ条件に基づく観測可能な振る舞いを検証しなければなりません。
なお、`*/internal/*` の import 禁止、`skip`/`only`/`todo` の禁止、自己比較・定数アサーション（`assert.ok(true)` / `assert.strictEqual(a, a)` 等）は ESLint と `ast-grep` で静的に強制されます。以下はレビューおよびテスト設計時に必ず守るべき品質ルールです。

## 1. トートロジーテストと内部モジュール直結の禁止

feature の公開エントリーポイント（`index.ts` やコマンド・エントリーポイント）経由でテストし、実装と同じ数式や分岐ロジックをテスト側に複製して期待値を計算しないでください。

**Incorrect:**
```ts
import { computeTotalInternal } from "../layers/extension-host/features/delete-redmine-items/internal/helper";

test("computes count", () => {
  const ids = [1, 2];
  assert.strictEqual(computeTotalInternal(ids), ids.length * 2);
});
```

**Correct:**
```ts
import * as assert from "node:assert/strict";
import { DashboardDeletionService } from "../layers/extension-host/features/delete-redmine-items";

test("rejects deletion when unread pending changes exist", async () => {
  const service = new DashboardDeletionService(createStubDependencies({ unreadableCount: 1 }));
  const result = await service.deleteTicket({ ticketId: 10 });
  assert.strictEqual(result.status, "blocked");
});
```

## 2. 内部モジュールの過剰なモック禁止

モックやスタブは外部 I/O 境界（Redmine HTTP クライアント、VS Code API、ファイルシステム、時刻）のみに限定してください。ドメイン・feature 内部モジュールをモックして呼び出し回数だけを検証するテストは禁止します。

**Incorrect:**
```ts
test("calls internal assessment", async () => {
  const assessStub = sinon.stub(internalModule, "assessDeletion").resolves({ ok: true });
  await service.deleteTicket({ ticketId: 10 });
  assert.strictEqual(assessStub.calledOnce, true);
});
```

**Correct:**
```ts
test("preserves queued child updates and reports blocked deletion", async () => {
  const store = createInMemorySyncStore({ pendingChildTicketIds: [11] });
  const service = new DashboardDeletionService({ syncStore: store, redmineClient: failingClient });
  const outcome = await service.deleteTicket({ ticketId: 10 });
  assert.deepStrictEqual(outcome, { status: "blocked", reason: "unsynced-descendants" });
});
```

## 3. 空虚なアサーション（原因・詳細検証の欠落）の禁止

存在確認だけ（`assert.ok(result)` のみ）や例外種別・メッセージを指定しない 1 引数の `assert.throws(fn)` / `assert.rejects(promise)` ではなく、具体的なドメイン値・状態遷移・エラー型／メッセージを検証してください。

**Incorrect:**
```ts
test("rejects invalid ticket input", async () => {
  const res = await createTicket({ subject: "ok" });
  assert.ok(res);
  await assert.rejects(() => createTicket({ subject: "" }));
});
```

**Correct:**
```ts
test("creates ticket and rejects blank subject with specific validation error", async () => {
  const ticket = await createTicket({ subject: "Fix sync" });
  assert.deepStrictEqual(ticket, { id: 42, subject: "Fix sync" });
  await assert.rejects(
    () => createTicket({ subject: "" }),
    /Subject is required/,
  );
});
```

## 4. 境界条件と異常系の網羅

正常系だけでなく、`SPEC.md` や受け入れ条件にある境界条件・失敗ケース（空配列、境界値 0/負数、権限不足 403、`commit_unknown`、接続スコープ不一致、古い `revision` / `attemptGeneration`）を必ずテストで覆ってください。また、テスト追加時は対象実装を意図的に壊してそのテストが失敗することを確認してください。

## 5. コピペ肥大化の禁止

1 つの `test(...)` ブロックは単一の振る舞いに絞り（目安: アサーション 5 件以下・40 行以下）、共通のセットアップはテストヘルパー／ファクトリへ切り出してください。

Reference: [src/layers/extension-host/features/delete-redmine-items/](../../src/layers/extension-host/features/delete-redmine-items/index.ts)
