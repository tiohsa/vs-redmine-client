---
title: Project Invariants & Synchronization Boundaries
impact: CRITICAL
tags:
  - invariants
  - sync
  - security
  - scope
---

# Project Invariants & Synchronization Boundaries

`redmine-client` の同期整合性・認証分離・スコープ安全性を守るためのリポジトリ固有不変条件です。すべての変更で逸脱なく遵守してください。

## 1. 仕様とドキュメントの権威

- 機能・アーキテクチャー・永続化の正本仕様は [docs/README.md](../../docs/README.md) から参照する。
- 挙動を変更する場合は、同じ変更内で正本仕様および関連テストも更新する。
- Dashboard UI / ビジュアル仕様はローカル `DESIGN.md` を優先し、該当がない場合は既存規約を維持する。
- `AGENTS.md` は英語で維持し、応答・レビューコメント・その他のドキュメントは日本語で記述する（コマンド・API 名・識別子・コード表記は原文のまま）。
- `dist/` と `out/` は直接編集せず、ビルドスクリプトで再生成する。

## 2. Dashboard 境界とネットワーク・認証分離

- **Dashboard Boundary:** Webview からのメッセージは信頼できない入力として扱い、controller / service / application ロジックへ渡す前に [dashboardProtocol.ts](../../src/dashboard/dashboardProtocol.ts) と [dashboardMessageValidation.ts](../../src/dashboard/dashboardMessageValidation.ts) で必ず検証する。
- **Credentials & Network Isolation:**
  - API キーは正規化した `connectionScope` ハッシュをキーにして VS Code `SecretStorage` に保存する。スコープ間で認証情報を再利用・漏洩・継承しない。
  - 非暗号化 HTTP はループバックホスト（`localhost`, `127.0.0.1`, `::1`）のみ許可し、それ以外の HTTP エンドポイントには認証情報を送信する前に拒否する。
  - ユーザー向け文字列には `vscode.l10n.t` を使用する。

## 3. スコープ分離・同期ライフサイクル・原子性

- **Scope & Offline Persistence:** 下書き・キュー・操作・永続エフェクトは `connectionScope` ごとに厳密に分離する。[offlineSyncStore.ts](../../src/views/offlineSyncStore.ts) の状態変更はスコープのトランザクション境界内でスナップショットを読み取り、メモリ公開前に永続化する。スキーマ・キー・`revision`・`attemptGeneration` の後方互換と移行パスを保持する。
- **Synchronization Lifecycle & Atomic Transitions:** リモート書き込みは [syncEngine.ts](../../src/app/syncEngine.ts) および `src/app/ticketSync/` の順序（`remote write -> read-back / reconciliation -> local finalization`）を厳守し、バイパスしない。Primary Operation フェーズと Primary Effect 状態は `SyncOperationRepository.transitionPrimaryRemoteWrite` で原子的に遷移させ、台帳を乖離させない。
- **Generations, Compensation & Unknown Outcomes:** 古い `revision` や `attemptGeneration` からのコールバック・再試行・確定処理は永続化せず拒否する。Planned Effects は単調かつ冪等とし、明示的な補償フロー以外で非 planned から planned へ戻さない。`commit_unknown` や再試行不可エラーは自動再試行せず、凍結済み `RequestSnapshot` を用いた明示的再試行のみ許可する。
- **Attachment Identity:** リモート書き込みの識別情報（`contentHash`, `contentSize`, `spoolFilePath`）は書き込み開始前に凍結し、再試行や VS Code 再起動を跨いでも ID を再生成しない。

## 4. 変更スコープと完了条件

- 1ファイル1責務・1トップレベル実装クラスを基本とし、入力検証・業務判断・永続化・UI 提示など変更理由が異なる関心事はファイルを分離する。
- 無関係なリファクタリング、新規依存の勝手な追加、TypeScript strictness の緩和（`any`、広範な型アサーション、チェック無効化）を行わない。
- 破壊的動作（破棄・強制同期・補償・移行）を暗黙に広げない。
- Electron / Chromium サンドボックス制限により Extension Host テストがブロックされた場合は、ブロッカーと未検証リスクを最終報告に明記する。
