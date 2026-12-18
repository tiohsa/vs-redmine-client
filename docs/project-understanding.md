# Redmine Client (vs-redmine-client) Project Understanding

| Field | Value |
|---|---|
| Investigation Date | `2026-12-19` |
| Target Root | `.`（リポジトリルート `vs-redmine-client`） |
| Commit Hash | `680ea5e` |
| Target Scope | フルリポジトリ（VS Code 拡張機能 `redmine-client` v0.11.0） |

## Table of Contents

- [Summary](#summary)
- [Quick Start For New Contributors](#quick-start-for-new-contributors)
- [Technology Stack](#technology-stack)
- [Repository Structure](#repository-structure)
- [Architecture & Diagrams](#architecture--diagrams)
- [Main Workflows](#main-workflows)
- [Key Files And Symbols](#key-files-and-symbols)
- [Configuration And Operations](#configuration-and-operations)
- [Testing Strategy](#testing-strategy)
- [Risks, Gaps, And Open Questions](#risks-gaps-and-open-questions)
- [Suggested Reading Order](#suggested-reading-order)
- [Manual Notes (Preserved on Refresh)](#manual-notes-preserved-on-refresh)

## Summary

- Purpose: Redmine 6.1 / 7.0 のチケット・コメント運用を VS Code 内の単一 Activity Bar Dashboard Webview（`redmine-clientActivityDashboard`）と Markdown エディタ上で完結させる VS Code 拡張機能。オフライン同期キュー、競合検出と diff 解決、画像自動アップロード（永続スプール）、Mermaid ブロック変換（`{{mermaid ... }}`）、接続スコープ別の認証情報・状態分離を備える（[README.md](../README.md), [package.json](../package.json)）。
- Primary users or use cases: VS Code を日常的に利用する開発者・プロジェクトメンバーによるチケットの一覧/検索/新規作成/子チケット作成、Markdown ファイルとしての編集・保存同期、コメントの追加/編集/削除、およびネットワーク障害や競合発生時の安全な同期復旧。
- Current confidence: 高（全プロダクションコードの `src/layers/` 完全移行完了後、`pnpm run verify` [585 modules / 2926 deps / 境界違反 0 / `ast-grep` 全合格]、`DASHBOARD_UI_NO_SANDBOX=1 pnpm run test:dashboard-ui`、および `pnpm test` [`1819 passing`] のすべてで通過を確認済み。未実行の Docker E2E / 依存導入コマンドのみ `(unverified)` とする）。

## Quick Start For New Contributors

- Reference docs:
  - 利用手順・設定一覧・コマンド一覧: [README.ja.md](../README.ja.md) / [README.md](../README.md)
  - アーキテクチャ規約・禁止事項・開発フロー: [AGENTS.md](../AGENTS.md) / [agents/rules/project-invariants.md](../agents/rules/project-invariants.md)
  - 機能仕様の正本インデックス: [docs/README.md](README.md)
  - 開発・テスト・E2E 検証手順: [docs/development.md](development.md)
- Read first: `package.json`（拡張のマニフェスト定義）→ `src/extension.ts`（`activate`）→ `agents/rules/project-invariants.md`
- Run locally:
  - 依存パッケージ導入: `pnpm install --frozen-lockfile` `(unverified)`
  - コンパイル / パッケージビルド: `pnpm run compile` / `pnpm run build:all`
  - VS Code 上でのデバッグ: リポジトリを開き **Run Extension**（F5）で Extension Host を起動する（[README.md](../README.md) 参照・`(unverified)`）
- Run tests:
  - Extension Host 統合テスト: `pnpm test`（1819 passing 確認済み。CI 等の headless Linux では `xvfb-run -a pnpm test`）
  - Dashboard UI ブラウザ検証: `DASHBOARD_UI_NO_SANDBOX=1 pnpm run test:dashboard-ui`（実 Chrome 検証 PASS 確認済み）
  - Docker Redmine E2E: `pnpm run test:e2e` `(unverified)`
- Useful commands:
  - 型チェック + Lint + ビルド + 機能マップ検証の一括実行: `pnpm run verify`
  - 静的解析一式（ESLint / `dependency-cruiser` / `ast-grep`）: `pnpm run lint`

## Technology Stack

| Area | Technology | Evidence (`path` + symbol) |
|---|---|---|
| Runtime | Node.js 22 / VS Code Extension Host (`vscode` `^1.107.0`) | `package.json` (`engines.vscode`, `devDependencies["@types/node"]`), `.github/workflows/ci.yml` (`node-version: '22'`) |
| Language & Compiler | TypeScript 5.9 (`strict: true`, `target: ES2022`, `module: Node16`) | `tsconfig.json` (`compilerOptions`), `package.json` (`devDependencies.typescript`) |
| Package / Build | pnpm 10, webpack 5 (`ts-loader`, `target: 'node'`, `dist/extension.js`), `@vscode/vsce` | `webpack.config.js` (`extensionConfig`), `package.json` (`scripts`, `main`), `.github/workflows/ci.yml` |
| UI / Presentation | VS Code Webview View (`redmine-clientActivityDashboard`), TS 生成 HTML/CSS/JS, Markdown Editor + `TicketCodeLensProvider` + StatusBar + `vscode.l10n.t` | `src/layers/webview/features/dashboard-ui/index.ts` (`buildDashboardHtml`), `src/layers/extension-host/features/dashboard/index.ts` (`DashboardWebviewProvider`), `src/extension.ts` (`activate`), `l10n/bundle.l10n.ja.json` |
| Quality & Guardrails | ESLint 9 (`typescript-eslint`), `dependency-cruiser`, `@ast-grep/cli`, `verification/verify-cli.mjs` | `package.json` (`scripts.lint`, `scripts.verify`), `.dependency-cruiser.cjs`, `sgconfig.yml` |
| Test Tools | Mocha (`@types/mocha`), `@vscode/test-cli` / `@vscode/test-electron`, Chrome headless UI 検証, Docker Compose (Redmine) | `package.json` (`scripts.test*`), `scripts/check-dashboard-ui.cjs`, `docker/redmine/compose.yml` |
| Storage / Integrations | Redmine 6.1 / 7.0 REST API (`http`/`https` + `X-Redmine-API-Key`), VS Code `SecretStorage` / `globalState` / `workspaceState` / `globalStorageUri` | `src/layers/extension-host/features/redmine-api/index.ts` (`requestJson`), `src/layers/extension-host/features/connection/index.ts` (`initializeApiKeyStore`), `src/extension.ts` (`activate`) |

## Repository Structure

| Path | Role |
|---|---|
| `src/extension.ts` | 拡張機能の Composition Root（`activate`, `deactivate`）。ストア初期化、同期エンジン・ビュー（`buildDashboardHtml` 注入）・エディタイベント・コマンド登録、設定変更監視を担う。 |
| `src/contracts/` | ランタイム非依存の共有契約・DTO（`dashboardProtocol.ts`, `dashboardStrings.ts`, `ticketListSettings.ts`, `redmineTypes.ts`, `syncTypes.ts`, `referenceExample.ts`）。 |
| `src/packages/framework-core/` | 低レベルタイマー API ラッパー（`scheduleTask`）など、レイヤー層から直接呼ぶことを許可された共有基盤。 |
| `src/layers/extension-host/entry-points/` | コマンド登録・ビュー登録エントリ群（`commandRegistry.ts`, `commandDeps.ts`, `viewRegistry.ts`, `*CommandRegistrations.ts`, `referenceExample.ts` 等）。 |
| `src/layers/extension-host/features/connection/` | 接続先設定、`AsyncLocalStorage` スコープ管理（`connectionContext.ts`）、URL ハッシュ（`connectionScope.ts`）、`SecretStorage` API キー管理（`apiKeyStore.ts`）。 |
| `src/layers/extension-host/features/redmine-api/` | Redmine REST API クライアント（`client.ts`, `issues.ts`, `comments.ts`, `projects.ts`, `attachments.ts`, `users.ts`, `httpError.ts`）。 |
| `src/layers/extension-host/features/shared-utils/` | 共通ユーティリティ（3-way マージ、画像リンク解析/検証/アップロード、Mermaid 変換、OutputChannel ロガー `redmineLogger.ts` 等）。 |
| `src/layers/extension-host/features/ticket-workspace/` | 下書きストア、フロントマターテンプレート、一覧設定・表示ストア、TreeView 補助群。 |
| `src/layers/extension-host/features/save-queue/` | `vscode` 非依存の保存デバウンス・直列化キュー（`saveSyncQueue.ts`）。 |
| `src/layers/extension-host/features/sync-core/` | 同期エンジン（`syncEngine.ts`）、`SyncCoordinator`・ステートマシン（`syncStateMachine.ts`）、オフラインストア（`offlineSyncStore.ts`）、永続スプール、競合解決、エディタ同期制御。 |
| `src/layers/extension-host/features/workspace-commands/` | チケット/コメント作成・再読込・オフライン同期・ブラウザ遷移等のコマンドハンドラ群。 |
| `src/layers/extension-host/features/dashboard/` | Dashboard Webview のプロバイダ・ルータ・コントローラ・状態ストア・業務サービス・ViewModel 群。 |
| `src/layers/extension-host/features/{delete-redmine-items,change-ticket-project,open-in-browser,reference-example}/` | 個別ユースケース機能モジュール群（`index.ts` のみを公開境界として提供）。 |
| `src/layers/webview/features/dashboard-ui/` | Dashboard Webview 用の HTML/CSS/Script/Icon/リサイズ計算（`vscode` および Node 組み込み非依存）。 |
| `src/test/` | Mocha + `@vscode/test-cli` テスト群（215 個の `.test.ts` ファイル、うち `src/test/live/` 配下に実 Redmine 向け 16 ファイル）。 |
| `docs/`, `agents/rules/` | 機能仕様の正本（[docs/README.md](README.md) 起点で `docs/features/` の `connection.md`, `dashboard.md`, `tickets.md`, `comments.md`, `attachments.md`, `offline-sync.md`, `sync-recovery.md` の 7 仕様を管理）、開発・検証手順（`docs/development.md`）、エージェント不変条件・テスト規約。ルートの [SPEC.md](../SPEC.md) は汎用 Agent-First アーキテクチャ規約仕様として分離。 |
| `rules/`, `rule-tests/`, `verification/`, `scripts/`, `docker/redmine/`, `l10n/` | `ast-grep` ルールと単体テスト、統合検証 CLI と `feature-map.json`、UI/ライブテスト実行スクリプト、Docker Redmine 定義、日本語/英語 l10n リソース。 |

## Architecture & Diagrams

本プロジェクトは全プロダクションコードをクリーンなレイヤー構造へ完全移行済みであり、`src/extension.ts` を Composition Root として `src/layers/extension-host/entry-points/` → `src/layers/extension-host/features/*` → `src/contracts/` & `src/packages/framework-core/` の一方向依存を `.dependency-cruiser.cjs` で強制している。Webview UI（`src/layers/webview/features/dashboard-ui`）と Extension Host（`src/layers/extension-host/features/dashboard`）は直接相互参照せず、`src/contracts/dashboardProtocol.ts` / `dashboardStrings.ts` および `src/extension.ts` からの `buildHtml` 注入で疎結合を保っている（[AGENTS.md](../AGENTS.md), [.dependency-cruiser.cjs](../.dependency-cruiser.cjs)）。

### System & Module Architecture (Required)

```mermaid
flowchart TD
  User["VS Code User"] --> WebviewUI["layers/webview/dashboard-ui"]
  User --> Editor["Markdown Editor"]
  EntryRoot["src/extension.ts (activate)"] --> WebviewUI
  EntryRoot --> EntryPoints["layers/extension-host/entry-points"]

  subgraph ExtHost["Extension Host Layers"]
    EntryPoints --> DashFeat["features/dashboard"]
    EntryPoints --> SyncCore["features/sync-core"]
    EntryPoints --> Cmds["features/workspace-commands"]
    DashFeat --> SyncCore
    DashFeat --> DeleteFeat["features/delete-redmine-items"]
    SyncCore --> SaveQueue["features/save-queue"]
    SyncCore --> RedmineAPI["features/redmine-api"]
    RedmineAPI --> Conn["features/connection"]
    SyncCore --> Contracts["src/contracts & framework-core"]
  end

  subgraph External["External & VS Code Storage"]
    RedmineServer["Redmine 6.1 / 7.0 API"]
    VSStorage["VS Code Storage (SecretStorage / State / Spool)"]
  end

  RedmineAPI --> RedmineServer
  Conn --> VSStorage
  SyncCore --> VSStorage
```

**Evidence:**
- `src/extension.ts` (`activate`)
- `.dependency-cruiser.cjs` (`forbidden`)
- `src/layers/extension-host/features/dashboard/index.ts` (`DashboardWebviewProvider`)

### Primary Request / Data Flow (Conditional)

Markdown チケット/コメントの保存または明示的同期から、オフラインキュー永続化、Redmine リモート書き込み、リードバック照合、ローカル反映までの一連のフローを示す。

```mermaid
sequenceDiagram
  participant Editor as "Markdown Editor"
  participant EventCtrl as "editorEventController"
  participant SyncCtrl as "syncController"
  participant SyncCoord as "SyncEngine / SyncCoordinator"
  participant OfflineStore as "offlineSyncStore"
  participant RedmineAPI as "Redmine 6.1 / 7.0 API"

  Editor->>EventCtrl: "Save / Sync command"
  EventCtrl->>SyncCtrl: "syncOnSave / syncEditorAndNotify"
  SyncCtrl->>SyncCoord: "sync(key, context)"
  SyncCoord->>OfflineStore: "Persist intent & phase"
  SyncCoord->>RedmineAPI: "requestJson (remote write)"
  RedmineAPI-->>SyncCoord: "HTTP response / Created ID"
  SyncCoord->>RedmineAPI: "Read-back & reconciliation"
  SyncCoord->>OfflineStore: "Mark local_finalize_pending / completed"
  SyncCoord-->>Editor: "Local finalization (update / rename)"
```

**Evidence:**
- `src/layers/extension-host/features/sync-core/index.ts` (`createSyncController`, `SyncCoordinator`)
- `src/layers/extension-host/features/sync-core/internal/app/ticketSync/syncCoordinator.ts` (`SyncCoordinator.sync`)
- `src/layers/extension-host/features/redmine-api/index.ts` (`requestJson`)

### Sync Operation Lifecycle

`SyncOperationRepository` と `syncStateMachine.ts` が管理する同期操作の状態遷移を示す。`commit_unknown` 発生時は自動リトライせず、凍結済みスナップショットまたはリードバック照合を用いた明示的リカバリのみで遷移する（[agents/rules/project-invariants.md](../agents/rules/project-invariants.md)）。

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> preparing : "begin_preparation"
  preparing --> remote_write_started : "start_normal_remote_write"
  preparing --> queued : "abort_before_remote_write"
  remote_write_started --> remote_committed : "record_remote_commit"
  remote_write_started --> commit_unknown : "mark_commit_unknown"
  remote_write_started --> queued : "abort_known_remote_failure"
  commit_unknown --> remote_committed : "assume_remote_commit"
  commit_unknown --> local_finalize_pending : "record_reconciled_identity"
  commit_unknown --> remote_write_started : "start_explicit_retry_remote_write"
  remote_committed --> reconciliation_pending : "mark_reconciliation_pending"
  remote_committed --> local_finalize_pending : "mark_local_finalize_pending"
  reconciliation_pending --> local_finalize_pending : "record_reconciled_identity"
  local_finalize_pending --> completed : "complete"
  completed --> [*]
```

**Evidence:**
- `src/layers/extension-host/features/sync-core/internal/app/ticketSync/syncStateMachine.ts` (`ALLOWED_TRANSITIONS`, `applyGenericTransition`)
- `agents/rules/project-invariants.md` (`Synchronization Lifecycle & Atomic Transitions`)

## Main Workflows

### 1. 拡張機能の起動と接続スコープ切替

- Entry point (`path` + symbol): `src/extension.ts` (`activate`)
- Key files (`path` + symbol):
  - `src/layers/extension-host/features/connection/index.ts` (`getConnectionScope`, `initializeApiKeyStore`)
  - `src/layers/extension-host/features/sync-core/index.ts` (`initializeDraftStore`, `initializeOfflineSyncStore`, `switchOfflineSyncStore`, `DurableUploadSpoolStore`, `resolveUploadSpoolOwner`)
  - `src/layers/extension-host/entry-points/viewRegistry.ts` (`registerViews`)
  - `src/layers/extension-host/entry-points/commandRegistry.ts` (`registerCommands`)
- Flow:
  1. `getBaseUrl()` から `connectionScope` を正規化し、下書きストア・新規チケット下書きストア・オフライン同期ストア・画像アップロードスプール（`globalStorageUri.fsPath` 配下）・`SecretStorage` ベース API キーストアを初期化する。
  2. `createSyncEngine`、`registerViews`（`buildHtml: buildDashboardHtml` を注入）、`createNotificationController`、`createSyncController`、`registerEditorEvents`、`registerCommands` を順に組み立てて登録する。
  3. `vscode.workspace.onDidChangeConfiguration` で `redmine-client.baseUrl` 変更を検知すると、`switchOfflineSyncStore` や `refreshEditorConnectionScopes`、`dashboardProvider.resetForConnectionChange()` を順次実行し、異なる接続先間の状態混在を防止する。
- Validation or tests: `src/test/` 配下のストア・スコープ関連ユニットテスト（`pnpm test` で通過確認済み）。

### 2. 接続先設定・API キー認証・HTTPS 強制

- Entry point (`path` + symbol): `src/layers/extension-host/features/redmine-api/index.ts` (`requestJson`), `src/layers/extension-host/features/connection/index.ts` (`setApiKey`, `resolveApiKeyForScope`)
- Key files (`path` + symbol):
  - `src/layers/extension-host/features/redmine-api/internal/client.ts` (`assertSecureUrl`, `ensureConfig`, `performRequest`)
  - `src/layers/extension-host/features/connection/internal/connectionContext.ts` (`normalizeBaseUrl`, `runWithConnectionScope`, `getScopedBaseUrl`)
  - `src/layers/extension-host/features/connection/internal/apiKeyStore.ts` (`initializeApiKeyStore`, `migrateLegacyKey`, `scopedSecretKey`)
  - `src/layers/extension-host/features/connection/internal/connectionScope.ts` (`getConnectionScopeHash`)
- Flow:
  1. API キーは `redmine-client.apiKey:<sha256-16hex>` 形式で `connectionScope` ごとに `vscode.SecretStorage` へ保存される（旧シングルキーからの移行処理 `migrateLegacyKey` を含む）。
  2. `requestJson` は `AsyncLocalStorage`（`runWithConnectionScope`）または現行設定から `baseUrl` を解決し、`assertSecureUrl` により `https:` またはループバック（`localhost`, `127.0.0.1`, `[::1]`）の `http:` のみを許可する。
  3. リクエスト URL が設定済みオリジンと一致することを確認した上で `X-Redmine-API-Key` ヘッダを付与して Node.js `https`/`http` で通信する（応答上限 `MAX_RESPONSE_BYTES = 10 MiB`）。
- Validation or tests: `src/test/apiKeyStore.test.ts` 等（`pnpm test` で通過確認済み）。

### 3. Dashboard Webview と Extension Host の通信

- Entry point (`path` + symbol): `src/layers/extension-host/features/dashboard/index.ts` (`DashboardWebviewProvider.resolveWebviewView`)
- Key files (`path` + symbol):
  - `src/layers/extension-host/features/dashboard/internal/DashboardMessageRouter.ts` (`DashboardMessageRouter.route`)
  - `src/layers/extension-host/features/dashboard/internal/dashboardMessageValidation.ts` (`validateDashboardMessage`)
  - `src/layers/extension-host/features/dashboard/internal/DashboardController.ts` (`DashboardController`)
  - `src/layers/extension-host/features/dashboard/internal/DashboardStateStore.ts` (`DashboardStateStore`)
  - `src/layers/webview/features/dashboard-ui/index.ts` (`buildDashboardHtml`)
- Flow:
  1. Activity Bar ビュー `redmine-clientActivityDashboard` が解決されると、注入された `buildHtml`（`buildDashboardHtml`）と多言語文字列（`buildDashboardStrings`）により CSP nonce 付き HTML を生成して Webview に渡す。
  2. Webview からの生メッセージはすべて `DashboardMessageRouter.route` で `validateDashboardMessage` を通して検証され、不正メッセージは `logOperation` に記録して破棄される。
  3. 検証済みリクエストは `DashboardController` へ委譲され、Tickets / Unsynced / Editing / Settings 各タブの操作や削除（`DashboardDeletionService`）を実行し、`DashboardStateStore` の更新イベントを `webview.postMessage` で配信する。
- Validation or tests: `DASHBOARD_UI_NO_SANDBOX=1 pnpm run test:dashboard-ui`（headless Chrome による `scripts/check-dashboard-ui.cjs`、PASS 確認済み）。

### 4. Markdown エディタ編集・オフライン同期・障害復旧

- Entry point (`path` + symbol): `src/layers/extension-host/features/sync-core/index.ts` (`registerEditorEvents`, `createSyncController`)
- Key files (`path` + symbol):
  - `src/layers/extension-host/features/sync-core/internal/app/syncEngine.ts` (`SyncEngine`)
  - `src/layers/extension-host/features/sync-core/internal/app/ticketSync/syncCoordinator.ts` (`SyncCoordinator.sync`)
  - `src/layers/extension-host/features/sync-core/internal/app/ticketSync/syncStateMachine.ts` (`applyGenericTransition`, `retainDurableEffectsForRetry`)
  - `src/layers/extension-host/features/sync-core/internal/views/offlineSyncStore.ts` (`listSyncOperations`)
  - `src/layers/extension-host/features/sync-core/internal/app/ticketSync/uploadSpoolStore.ts` (`DurableUploadSpoolStore`)
  - `src/layers/extension-host/features/save-queue/index.ts` (`scheduleSave`, `enqueueSave`)
- Flow:
  1. Markdown エディタが開かれると `buildRegisterEditorDocument` がチケット/コメント/新規下書きを識別して登録し、コンテキストキー（`redmine-client.isTicketEditor`, `redmine-client.isExistingTicketEditor`）とステータスバーを更新する。
  2. 保存（`auto` モード時は即時、`manual` モード時はキュー追加）または `redmine-client.syncToRedmine` 等で同期が起動すると、`SyncEngine` → `SyncCoordinator` が `offlineSyncStore` 上の操作をフェーズ遷移させながら実行する。
  3. 画像や添付ファイルは送信前に `DurableUploadSpoolStore` へハッシュ・サイズ付きで凍結永続化され、リモート書き込み後は `read-back / reconciliation` を経て `local finalization`（新規チケット作成後は同一ファイルを既存チケット更新用へ書換/リネーム）で完了する。
- Validation or tests: `src/test/ticketSyncService.test.ts`, `src/test/uploadSpoolStore.test.ts`（`pnpm test` で通過確認済み）、および `src/test/live/` 配下の実 Redmine テスト（`(unverified)`）。

### 5. レイヤー境界と静的ガードレール検証

- Entry point (`path` + symbol): `verification/verify-cli.mjs` (`package.json` `scripts.verify`)
- Key files (`path` + symbol):
  - `.dependency-cruiser.cjs` (`forbidden`)
  - `eslint.config.mjs`, `sgconfig.yml`, `rules/*.yml`, `rule-tests/*-test.yml`
  - `src/layers/extension-host/features/delete-redmine-items/index.ts` (`DashboardDeletionService`)
  - `src/layers/extension-host/features/change-ticket-project/index.ts` (`changeTicketProject`)
  - `src/layers/extension-host/features/open-in-browser/index.ts` (`openBrowserIssue`)
  - `src/packages/framework-core/index.ts` (`scheduleTask`)
- Flow:
  1. `src/layers/<runtime>/features/<id>/` の機能モジュールは `index.ts` のみを公開 API とし、`internal/` への外部参照・ランタイム越境・循環依存を `.dependency-cruiser.cjs` が遮断する。
  2. `ast-grep` ルールにより、レイヤー内の生タイマー API（`framework-core` の `scheduleTask` を使用）、生 `console.*`、ファイル単位 `@ts-*` 抑制、空虚なテストアサーションを検出する。
  3. `pnpm run verify` は型チェック・Lint（ESLint + `depcruise` + `ast-grep`）・ビルド・`verification/feature-map.json` の整合性を一括検証する。
- Validation or tests: `pnpm run lint` / `pnpm run verify`（通過確認済み）。また `verification/feature-map.json` には利用者の主要操作として 6 機能（`connection`, `ticket-browsing`, `ticket-editing`, `comments`, `offline-sync`, `editor-defaults`）と各性能予算（既定: 起動 `5000ms`、操作 `2000ms`、描画 `16ms`）・検証スクリプト群が登録されている。

## Key Files And Symbols

| File + Symbol | Why it matters |
|---|---|
| `src/extension.ts` (`activate`) | 拡張機能の全コンポーネント初期化・登録・UI ビルダー注入と設定変更リスナーの起点。 |
| `src/layers/extension-host/features/redmine-api/index.ts` (`requestJson`) | HTTPS 検証・API キー付与・タイムアウト/サイズ上限付き HTTP 通信の唯一の中核。 |
| `src/layers/extension-host/features/connection/index.ts` (`initializeApiKeyStore`, `getConnectionScope`, `runWithConnectionScope`) | 接続スコープの正規化・`AsyncLocalStorage` 実行境界と `SecretStorage` への API キー隔離保存。 |
| `src/layers/extension-host/features/dashboard/index.ts` (`DashboardWebviewProvider`, `DashboardMessageRouter`, `DashboardController`) | Dashboard Webview 境界検証、4 タブ状態管理、各業務サービス・削除機能の調停役。 |
| `src/layers/webview/features/dashboard-ui/index.ts` (`buildDashboardHtml`) | CSP nonce 付き Dashboard Webview HTML/CSS/Script 生成。 |
| `src/layers/extension-host/features/sync-core/index.ts` (`SyncEngine`, `SyncCoordinator`, `listSyncOperations`, `DurableUploadSpoolStore`) | 同期エンジン・削除ガード・生成世代チェック・オフライン永続ストア・添付スプール・障害復旧の中核。 |
| `src/layers/extension-host/features/sync-core/internal/app/ticketSync/syncStateMachine.ts` (`ALLOWED_TRANSITIONS`, `applyGenericTransition`) | 同期フェーズの許容遷移と `commit_unknown`/補償時のエフェクト保持を規定する。 |
| `src/layers/extension-host/features/save-queue/index.ts` (`scheduleSave`, `enqueueSave`) | `vscode` 非依存の保存デバウンス・直列化キュー。 |
| `src/layers/extension-host/features/delete-redmine-items/index.ts` (`DashboardDeletionService`) | 削除保護・影響評価・参照実装パターン。 |
| `src/layers/extension-host/features/shared-utils/index.ts` (`logOperation`) | `OutputChannel("Redmine Client")` への構造化運用ログ出力ユーティリティ。 |

## Configuration And Operations

- Environment variables（コードおよびワークフロー参照のキー名のみ、値は記載しない）:
  - テスト / ヘッドレスブラウザ実行用: `ELECTRON_DISABLE_SANDBOX`, `ELECTRON_NO_SANDBOX`, `VSCODE_TEST_ELECTRON_ARGS`, `CHROME_BIN`, `DASHBOARD_UI_NO_SANDBOX`
  - Docker / ライブ Redmine E2E 用: `REDMINE_PORT`, `REDMINE_SYNC_LIVE_URL`, `REDMINE_API_KEY`, `REDMINE_LIVE_ONLY`, `REDMINE_LIVE_DEBUG`, `REDMINE_LIVE_REPORT_DIR`, `REDMINE_LIVE_FIXTURE`, `REDMINE_LIVE_FILES`, `REDMINE_LIVE_PHASE`, `REDMINE_LIVE_MARKER_PATH`, `REDMINE_LIVE_PROXY_URL`, `REDMINE_LIVE_STATE_PATH`, `REDMINE_LIVE_TRACE_PATH`, `REDMINE_LIVE_EXTENSIONS`, `REDMINE_LIVE_HOST_RESULT`, `REDMINE_LIVE_PERSISTENT_HOST`, `REDMINE_LIVE_SKIP_RESTART`, `REDMINE_LIVE_USER_DATA`, `REDMINE_LIVE_WORKER`, `REDMINE_LIVE_WORKSPACE`
  - 統合検証ハーネス用: `VERIFY_TYPECHECK_CMD`, `VERIFY_LINT_CMD`, `VERIFY_TEST_CMD`, `VERIFY_E2E_CMD`, `VERIFY_FAIL_FAST`, `VERIFY_STEP_TIMEOUT_MS`, `REDMINE_VERIFICATION_MAP`, `REDMINE_VERIFICATION_REPORT`
- VS Code 設定キー: `package.json` の `contributes.configuration.properties` に 16 項目（`redmine-client.baseUrl`, `ignoreSSLErrors`, `defaultProjectId`, `selectedProjectId`, `selectedProjectName`, `includeChildProjects`, `ticketListLimit`, `editorStorageDirectory`, `offlineSyncMode`, `requestTimeoutMs`, `ticketList.showStatus`, `ticketList.showDueDate`, `ticketList.showTracker`, `ticketList.showPriority`, `ticketList.showAssignee`, `ticketList.followActiveEditor`）を定義。各設定の説明は [README.md](../README.md) / [README.ja.md](../README.ja.md) を参照。
- Config files: `package.json`, `tsconfig.json`, `webpack.config.js`, `eslint.config.mjs`, `.dependency-cruiser.cjs`, `sgconfig.yml`, `.vscode-test.mjs`, `.vscode-test-live-recovery.mjs`, `verification/feature-map.json`, `docker/redmine/compose.yml`
- Build/deploy notes: `webpack.config.js` により `src/extension.ts` を `dist/extension.js`（CommonJS2, `externals: { vscode: 'commonjs vscode' }`）へバンドルする。`package.json` の `vscode:prepublish` は `pnpm run package`（production モード + hidden source map）。リリースは `.github/workflows/release.yml` により `v*` タグの push で起動し、`pnpm install --frozen-lockfile` → `pnpm run lint` → `pnpm exec tsc --noEmit` → `xvfb-run -a pnpm test` → `pnpm run package` → `pnpm exec vsce package --no-dependencies` → `softprops/action-gh-release` で `*.vsix` を添付した GitHub Release を作成する。
- 正本仕様の構成（`docs/features/*.md`）:
  - `connection.md`: HTTPS 必須（ループバック除外）・`connectionScope` ハッシュ別 `SecretStorage` 隔離・接続切替時の文書所有境界。
  - `dashboard.md`: Tickets / Unsynced / Editing / Settings の 4 タブ、詳細ドロワー（初期高さ `48%`・リサイズ）、`150ms` 検索デバウンス、`300ms` 編集反映デバウンス、並び替えとメンテナンスタスク。
  - `tickets.md`: 新規/子チケット作成・Markdown 編集・`6` 種 CodeLens・プロジェクト変更（`redmine-client.changeTicketProject`）・エディタ既定値・配下未同期変更を保護するチケット削除。
  - `comments.md`: タイムライン表示、コメント追加/編集（`mode: comment-create` / `comment-update`）、`PUT /journals/{journalId}.json` による本文消去削除。
  - `attachments.md`: ローカル画像アップロード、ファイル名衝突回避、`contentHash`/`contentSize`/`spoolFilePath` 凍結、Mermaid 変換。
  - `offline-sync.md`: `auto`/`manual` 保存キュー、スコープトランザクション、`remote write -> read-back -> local finalization`、HTTP 403/503 ハンドリング。
  - `sync-recovery.md`: `commit_unknown` 凍結再試行、`local_finalize_pending` 復旧、子チケット補償、3-way 競合解決、破棄と中止記録削除。
- Logging/observability: `src/layers/extension-host/features/shared-utils/index.ts` の `logOperation` が VS Code `OutputChannel("Redmine Client")` へタイムスタンプ・操作種別・`issue_id`・`project_id`・`response_status`・`error_type` 等を出力する（機密値出力禁止の詳細は [agents/rules/logging-and-secrets.md](../agents/rules/logging-and-secrets.md)）。

## Testing Strategy

- Test locations:
  - Extension Host 単体・統合テスト: `src/test/`（215 個の `.test.ts` ファイル。通常の `vscode-test` では `src/test/live/` 配下の 16 ファイルを除外し、モック/ローカルフィクスチャで実行する設定が `docs/development.md` に記載されている）
  - ライブ / E2E テスト: `src/test/live/`（16 ファイル、`docker/redmine/compose.yml` + `scripts/redmine-test-env.cjs` + `scripts/run-live-redmine-tests.cjs`）
  - Dashboard UI テスト: `scripts/check-dashboard-ui.cjs`（ブラウザ上で UI 描画と操作を検証）
  - ガードレールテスト: `rule-tests/*-test.yml`（`ast-grep test`）および `verification/verify-cli.mjs`
- What is well covered: 同期エンジン・ステートマシン遷移、オフラインキュー永続化・復旧、競合解決、API キーのスコープ分離、画像アップロードスプール、Dashboard プロトコル検証、新規レイヤー機能（削除・プロジェクト変更等）がテストファイル群として整備されている。
- Gaps or unknowns: `pnpm run verify`（`typecheck`, `lint`, `build:all`）、`pnpm test`（`1819 passing`）、および `DASHBOARD_UI_NO_SANDBOX=1 pnpm run test:dashboard-ui` はすべて通過を確認済みだが、実 Redmine を使う Docker E2E（`pnpm run test:e2e`）は未実行。なおヘッドレス Linux 環境では Electron / Chromium のサンドボックス制限回避（`xvfb-run` や `--no-sandbox` 系環境変数）が必要になる点が `.github/workflows/ci.yml` および `agents/rules/project-invariants.md` に明記されている。
- Recommended validation commands:
  - `pnpm run verify`
  - `pnpm run lint`
  - `pnpm run typecheck`
  - `pnpm test`（CI 等の headless Linux では `xvfb-run -a pnpm test`）
  - `DASHBOARD_UI_NO_SANDBOX=1 pnpm run test:dashboard-ui`
  - `pnpm run test:e2e` `(unverified)`

## Risks, Gaps, And Open Questions

| Item | Evidence or `[Inference]` | Follow-up |
|---|---|---|
| 一部機能モジュールの内部残存 `any` 型 | 事実: `src/layers/` への全ディレクトリ完全移行および `syncEngine.ts` の `any` 除去・全タイマー/ロギング規約統一は完了済みだが、`sync-core/internal/app/ticketSync/ticketUpdateHandler.ts` 等の一部モジュールやテストには `any` が残存している。 | 機能改修時に順次 `any` を具体型へ置き換える。 |
| 実 Redmine E2E テスト未実行 | 事実: `pnpm run verify`・`pnpm test`（`1819 passing`）・`test:dashboard-ui` は通過済みだが、`pnpm run test:e2e` および `src/test/live/` は未実行（`(unverified)`）。 | リリースや同期挙動の大幅変更時に Docker Redmine 環境で `pnpm run test:e2e` を実行する。 |

## Suggested Reading Order

1. [README.ja.md](../README.ja.md) / [AGENTS.md](../AGENTS.md) — 全体機能・開発ルール・禁止事項の把握
2. [docs/README.md](README.md) & [agents/rules/project-invariants.md](../agents/rules/project-invariants.md) — 仕様の正本インデックスと同期/認証の不変条件
3. `src/extension.ts` (`activate`) — Composition Root と全モジュールの結線
4. `src/layers/extension-host/features/redmine-api/index.ts` (`requestJson`) & `src/layers/extension-host/features/connection/index.ts` (`initializeApiKeyStore`) — Redmine 通信と接続スコープ別認証
5. `src/layers/extension-host/features/dashboard/index.ts` & `src/layers/webview/features/dashboard-ui/index.ts` — Webview 境界と Dashboard 制御
6. `src/layers/extension-host/features/sync-core/internal/app/ticketSync/syncCoordinator.ts` (`SyncCoordinator`) & `syncStateMachine.ts` (`ALLOWED_TRANSITIONS`) — 同期ライフサイクルと障害復旧の中核
7. `src/layers/extension-host/features/delete-redmine-items/index.ts` & `.dependency-cruiser.cjs` — 機能モジュールの公開境界と依存ルール

## Manual Notes (Preserved on Refresh)

<!-- Human-written notes in this section are preserved when refreshing docs/project-understanding.md. -->
