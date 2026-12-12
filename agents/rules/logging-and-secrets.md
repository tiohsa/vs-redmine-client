---
title: Enforce Structured Logging & Secret Protection
impact: CRITICAL
tags:
  - logging
  - security
  - secrets
  - observability
---

# 構造化ロギングと機密情報保護ルール

生の `console.log` / `console.error` 呼び出しは構造化フォーマットや機密情報マスキングをバイパスします。運用ログは集約ロガーを経由させ、API キーや本文・個人情報をログやエージェントコンテキストに出力しないでください。

## 1. 構造化ロギングルール

1. **レイヤー層での生 `console.*` 禁止:** `src/layers/`、`src/contracts/`、`src/packages/` では `console.log` / `info` / `debug` / `warn` / `error` を直接呼ばない（`ast-grep` ルール `no-console-log` で強制）。[redmineLogger.ts](../../src/utils/redmineLogger.ts) の `logOperation` または Extension Host 側のロギングアダプターを使用してください。
2. **外部 I/O と失敗境界のみログ記録:** Redmine API 通信や永続化失敗の境界でのみ記録し、純粋ロジック内にノイズとなるログを増やさない。
3. **握りつぶしの禁止:** エラーをログ記録するために catch した場合は、必ず再スローするか明示的な失敗結果を返し、成功扱いへ握りつぶさない。
4. **要約のみ記録:** `operation_type`、`request_time`、`issue_id`、`project_id`、`draft_id`、`response_status`、`error_type`、`retry_count` などの識別子・メトリクスのみを記録し、リクエスト本文全体や認証ヘッダーは出力しない。

**Incorrect:**
```ts
console.error("Failed request", apiKey, requestBody);
```

**Correct:**
```ts
import { logOperation } from "../utils/redmineLogger";

logOperation({
  operation_type: "issue.update",
  request_time: new Date().toISOString(),
  issue_id: issueId,
  response_status: err.status,
  error_type: err.type,
});
```

## 2. 機密情報・個人情報の保護

- **機密値をログ・UI エラーに出力しない:** Redmine API キー（`X-Redmine-API-Key`）、Authorization ヘッダー、認証トークン、生のチケット本文・個人情報はいかなるログレベルにも出さない。
- **認証情報は `SecretStorage` 専用:** API キーは必ず `connectionScope` ごとに VS Code `SecretStorage` へ保存し、設定ファイル・ローカル JSON・下書きへ保存しない。
- **`.env*` と鍵の除外:** `.gitignore` に `.env*` や認証用ファイルが含まれることを維持し、実環境の機密ファイルをコンテキストに読み込まない。

Reference: [src/utils/redmineLogger.ts](../../src/utils/redmineLogger.ts)
