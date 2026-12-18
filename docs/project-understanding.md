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

- Purpose: Redmine 6.1 のチケット・コメント運用を VS Code 内の単一 Activity Bar Dashboard Webview（`redmine-clientActivityDashboard`）と Markdown エディタ上で完結させる VS Code 拡張機能。オフライン同期キュー、競合検出と diff 解決、画像自動アップロード（永続スプール）、Mermaid ブロック変換（`{{mermaid ... }}`）、接続スコープ別の認証情報・状態分離を備える（[README.md](../README.md), [package.json](../package.json)）。
- Primary users or use cases: VS Code を日常的に利用する開発者・プロジェクトメンバーによるチケットの一覧/検索/新規作成/子チケット作成、Markdown ファイルとしての編集・保存同期、コメントの追加/編集/削除、およびネットワーク障害や競合発生時の安全な同期復旧。
- Current confidence: 高（エントリポイント、設定・API キー管理、Redmine HTTP クライアント、Dashboard Webview プロトコル、同期ステートマシン、依存境界ルール、CI/リリース定義、機能仕様 `docs/features/*.md` 全 7 ファイル、`verification/feature-map.json` を直接確認済み。また `pnpm run verify`（型チェック・Lint・依存境界・`ast-grep`・ビルド）および `xvfb-run -a pnpm test`（`1819 passing`）の成功を確認済み。未実行のコマンド（UI/Docker E2E 等）のみ `(unverified)` とする）。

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
  - Extension Host 統合テスト: `pnpm test`（ヘッドレス Linux では `xvfb-run -a pnpm test` で `1819 passing` 確認済み）
  - Dashboard UI ブラウザ検証: `pnpm run test:dashboard-ui` `(unverified)`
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
| UI / Presentation | VS Code Webview View (`redmine-clientActivityDashboard`), TS 生成 HTML/CSS/JS, Markdown Editor + `TicketCodeLensProvider` + StatusBar + `vscode.l10n.t` | `src/dashboard/DashboardWebviewProvider.ts` (`DashboardWebviewProvider`), `src/extension.ts` (`activate`), `l10n/bundle.l10n.ja.json` |
| Quality & Guardrails | ESLint 9 (`typescript-eslint`), `dependency-cruiser`, `@ast-grep/cli`, `verification/verify-cli.mjs` | `package.json` (`scripts.lint`, `scripts.verify`), `.dependency-cruiser.cjs`, `sgconfig.yml` |
| Test Tools | Mocha (`@types/mocha`), `@vscode/test-cli` / `@vscode/test-electron`, Chrome headless UI 検証, Docker Compose (Redmine) | `package.json` (`scripts.test*`), `scripts/check-dashboard-ui.cjs`, `docker/redmine/compose.yml` |
| Storage / Integrations | Redmine 6.1 REST API (`http`/`https` + `X-Redmine-API-Key`), VS Code `SecretStorage` / `globalState` / `workspaceState` / `globalStorageUri` | `src/redmine/client.ts` (`requestJson`), `src/config/apiKeyStore.ts` (`initializeApiKeyStore`), `src/extension.ts` (`activate`) |

## Repository Structure

| Path | Role |
|---|---|
| `src/extension.ts` | 拡張機能の起動点（`activate`, `deactivate`）。ストア初期化、同期エンジン・ビュー・エディタイベント・コマンド登録、設定変更監視を担う。 |
| `src/app/` | アプリケーション層の調停。コマンド/ビュー登録、エディタ変更監視、保存時同期制御、統一同期エンジン（`syncEngine.ts`）、永続同期・復旧（`ticketSync/`, `syncEffects/`）を含む。 |
| `src/dashboard/` | Activity Bar 上の単一 Dashboard Webview 実装。メッセージ検証・ルータ、コントローラ、状態ストア、業務サービス（`services/`）、ViewModel（`viewModels/`）、Webview 側スクリプト/スタイルを配置。 |
| `src/redmine/` | Redmine REST API クライアント。接続スコープ付きリクエスト実行（`client.ts`）、チケット・コメント・プロジェクト・添付・ユーザー API と HTTP エラー表現を提供。 |
| `src/config/` | 拡張設定読み取り（`settings.ts`）、接続 URL スコープ正規化・ハッシュ化（`connectionScope.ts`）、`SecretStorage` 連携の API キー管理（`apiKeyStore.ts`）。 |
| `src/views/` | ブラウンフィールド側のエディタ登録・下書きストア・オフライン同期キュー永続化（`offlineSyncStore.ts` 等）・競合解決 diff・CodeLens・フロントマター処理。 |
| `src/commands/` | コマンドパレットやメニューから起動される個別コマンド処理（コメント追加/編集、チケット作成/再読込、オフライン同期、ブラウザ遷移等）。 |
| `src/utils/` | 共通ユーティリティ（3-way マージ、Markdown 画像リンク解析/検証/アップロード、Mermaid 変換、OutputChannel ロガー `redmineLogger.ts`）。 |
| `src/layers/`, `src/contracts/`, `src/packages/framework-core/` | Brownfield Ratchet 方針に基づく新アーキテクチャ領域。`src/layers/extension-host/features/` に機能単位モジュールを配置し、`.dependency-cruiser.cjs` で境界を強制する（`src/layers/webview/` は `.gitkeep` のみ）。 |
| `src/test/` | Mocha + `@vscode/test-cli` テスト群（215 個の `.test.ts` ファイル、うち `src/test/live/` 配下に実 Redmine 向け 16 ファイル）。 |
| `docs/`, `agents/rules/` | 機能仕様の正本（[docs/README.md](README.md) 起点で `docs/features/` の `connection.md`, `dashboard.md`, `tickets.md`, `comments.md`, `attachments.md`, `offline-sync.md`, `sync-recovery.md` の 7 仕様を管理）、開発・検証手順（`docs/development.md`）、エージェント不変条件・テスト規約。ルートの [SPEC.md](../SPEC.md) は汎用 Agent-First アーキテクチャ規約仕様として分離。 |
| `rules/`, `rule-tests/`, `verification/`, `scripts/`, `docker/redmine/`, `l10n/` | `ast-grep` ルールと単体テスト、統合検証 CLI と `feature-map.json`、UI/ライブテスト実行スクリプト、Docker Redmine 定義、日本語/英語 l10n リソース。 |

## Architecture & Diagrams

本プロジェクトは `BROWNFIELD_RATCHET` モードを採用しており、既存のブラウンフィールド資産（`src/app/`, `src/dashboard/`, `src/views/`, `src/commands/`, `src/config/`, `src/redmine/`, `src/utils/`）で主要機能を提供しつつ、新規・切り出し機能を `src/layers/extension-host/features/<id>/`（公開境界は `index.ts` のみ）へ段階的に移行している（[AGENTS.md](../AGENTS.md), [.dependency-cruiser.cjs](../.dependency-cruiser.cjs)）。

### System & Module Architecture (Required)

```mermaid
flowchart TD
  User["VS Code User"] --> Webview["Dashboard Webview"]
  User --> Editor["Markdown Editor"]
  Webview --> Dash["src/dashboard/ (Router / Controller)"]
  Editor --> App["src/app/ (SyncEngine / Controllers)"]

  subgraph ExtHost["Extension Host (src/)"]
    Entry["src/extension.ts (activate)"] --> App
    Entry --> Config["src/config/ (apiKeyStore / connectionScope)"]
    Entry --> Views["src/views/ (offlineSyncStore / Drafts)"]
    Dash --> App
    Dash --> Layers["src/layers/extension-host/features/"]
    Dash --> Views
    App --> Views
    App --> RedmineClient["src/redmine/client.ts (requestJson)"]
    RedmineClient --> Config
  end

  subgraph External["External & VS Code Storage"]
    RedmineAPI["Redmine 6.1 API"]
    VSStorage["VS Code Storage (SecretStorage / State / Spool)"]
  end

  RedmineClient --> RedmineAPI
  Config --> VSStorage
  Views --> VSStorage
  App --> VSStorage
```

**Evidence:**
- `src/extension.ts` (`activate`)
- `.dependency-cruiser.cjs` (`forbidden`)
- `src/dashboard/DashboardWebviewProvider.ts` (`DashboardWebviewProvider`)

### Primary Request / Data Flow (Conditional)

Markdown チケット/コメントの保存または明示的同期から、オフラインキュー永続化、Redmine リモート書き込み、リードバック照合、ローカル反映までの一連のフローを示す。

```mermaid
sequenceDiagram
  participant Editor as "Markdown Editor"
  participant EventCtrl as "editorEventController"
  participant SyncCtrl as "syncController"
  participant SyncCoord as "SyncEngine / SyncCoordinator"
  participant OfflineStore as "offlineSyncStore"
  participant RedmineAPI as "Redmine 6.1 API"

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
- `src/app/syncController.ts` (`createSyncController`, `syncEditorAndNotify`)
- `src/app/ticketSync/syncCoordinator.ts` (`SyncCoordinator.sync`)
- `src/redmine/client.ts` (`requestJson`)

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
- `src/app/ticketSync/syncStateMachine.ts` (`ALLOWED_TRANSITIONS`, `applyGenericTransition`)
- `agents/rules/project-invariants.md` (`Synchronization Lifecycle & Atomic Transitions`)

## Main Workflows

### 1. 拡張機能の起動と接続スコープ切替

- Entry point (`path` + symbol): `src/extension.ts` (`activate`)
- Key files (`path` + symbol):
  - `src/config/connectionScope.ts` (`getConnectionScope`)
  - `src/views/ticketDraftStore.ts` (`initializeDraftStore`)
  - `src/views/offlineSyncStore.ts` (`initializeOfflineSyncStore`, `switchOfflineSyncStore`)
  - `src/app/ticketSync/uploadSpoolStore.ts` (`DurableUploadSpoolStore`, `resolveUploadSpoolOwner`)
  - `src/app/viewRegistry.ts` (`registerViews`)
  - `src/app/commandRegistry.ts` (`registerCommands`)
- Flow:
  1. `getBaseUrl()` から `connectionScope` を正規化し、下書きストア・新規チケット下書きストア・オフライン同期ストア・画像アップロードスプール（`globalStorageUri.fsPath` 配下）・`SecretStorage` ベース API キーストアを初期化する。
  2. `createSyncEngine`、`registerViews`、`createNotificationController`、`createSyncController`、`registerEditorEvents`、`registerCommands` を順に組み立てて登録する。
  3. `vscode.workspace.onDidChangeConfiguration` で `redmine-client.baseUrl` 変更を検知すると、`switchOfflineSyncStore` や `refreshEditorConnectionScopes`、`dashboardProvider.resetForConnectionChange()` を順次実行し、異なる接続先間の状態混在を防止する。
- Validation or tests: `src/test/` 配下のストア・スコープ関連ユニットテスト（`xvfb-run -a pnpm test` で通過確認済み）。

### 2. 接続先設定・API キー認証・HTTPS 強制

- Entry point (`path` + symbol): `src/redmine/client.ts` (`requestJson`), `src/config/apiKeyStore.ts` (`setApiKey`, `resolveApiKeyForScope`)
- Key files (`path` + symbol):
  - `src/redmine/client.ts` (`normalizeBaseUrl`, `assertSecureUrl`, `runWithConnectionScope`, `ensureConfig`, `performRequest`)
  - `src/config/apiKeyStore.ts` (`initializeApiKeyStore`, `migrateLegacyKey`, `scopedSecretKey`)
  - `src/config/connectionScope.ts` (`getConnectionScopeHash`)
- Flow:
  1. API キーは `redmine-client.apiKey:<sha256-16hex>` 形式で `connectionScope` ごとに `vscode.SecretStorage` へ保存される（旧シングルキーからの移行処理 `migrateLegacyKey` を含む）。
  2. `requestJson` は `AsyncLocalStorage`（`runWithConnectionScope`）または現行設定から `baseUrl` を解決し、`assertSecureUrl` により `https:` またはループバック（`localhost`, `127.0.0.1`, `[::1]`）の `http:` のみを許可する。
  3. リクエスト URL が設定済みオリジンと一致することを確認した上で `X-Redmine-API-Key` ヘッダを付与して Node.js `https`/`http` で通信する（応答上限 `MAX_RESPONSE_BYTES = 10 MiB`）。
- Validation or tests: `src/test/apiKeyStore.test.ts` 等（`xvfb-run -a pnpm test` で通過確認済み）。

### 3. Dashboard Webview と Extension Host の通信

- Entry point (`path` + symbol): `src/dashboard/DashboardWebviewProvider.ts` (`DashboardWebviewProvider.resolveWebviewView`)
- Key files (`path` + symbol):
  - `src/dashboard/DashboardMessageRouter.ts` (`DashboardMessageRouter.route`)
  - `src/dashboard/dashboardMessageValidation.ts` (`validateDashboardMessage`)
  - `src/dashboard/DashboardController.ts` (`DashboardController`)
  - `src/dashboard/DashboardStateStore.ts` (`DashboardStateStore`)
  - `src/dashboard/dashboardHtml.ts` (`buildDashboardHtml`)
- Flow:
  1. Activity Bar ビュー `redmine-clientActivityDashboard` が解決されると、CSP nonce 付き HTML（`buildDashboardHtml`）と多言語文字列（`buildDashboardStrings`）を生成して Webview に渡す。
  2. Webview からの生メッセージはすべて `DashboardMessageRouter.route` で `validateDashboardMessage` を通して検証され、不正メッセージは `logOperation` に記録して破棄される。
  3. 検証済みリクエストは `DashboardController` へ委譲され、Tickets / Unsynced / Editing / Settings 各タブの操作や削除（`DashboardDeletionService`）を実行し、`DashboardStateStore` の更新イベントを `webview.postMessage` で配信する。
- Validation or tests: `pnpm run test:dashboard-ui`（headless Chrome による `scripts/check-dashboard-ui.cjs`、`(unverified)`）。

### 4. Markdown エディタ編集・オフライン同期・障害復旧

- Entry point (`path` + symbol): `src/app/editorEventController.ts` (`registerEditorEvents`), `src/app/syncController.ts` (`createSyncController`)
- Key files (`path` + symbol):
  - `src/app/syncEngine.ts` (`SyncEngine`)
  - `src/app/ticketSync/syncCoordinator.ts` (`SyncCoordinator.sync`)
  - `src/app/ticketSync/syncStateMachine.ts` (`applyGenericTransition`, `retainDurableEffectsForRetry`)
  - `src/views/offlineSyncStore.ts` (`listSyncOperations`)
  - `src/app/ticketSync/uploadSpoolStore.ts` (`DurableUploadSpoolStore`)
- Flow:
  1. Markdown エディタが開かれると `buildRegisterEditorDocument` がチケット/コメント/新規下書きを識別して登録し、コンテキストキー（`redmine-client.isTicketEditor`, `redmine-client.isExistingTicketEditor`）とステータスバーを更新する。
  2. 保存（`auto` モード時は即時、`manual` モード時はキュー追加）または `redmine-client.syncToRedmine` 等で同期が起動すると、`SyncEngine` → `SyncCoordinator` が `offlineSyncStore` 上の操作をフェーズ遷移させながら実行する。
  3. 画像や添付ファイルは送信前に `DurableUploadSpoolStore` へハッシュ・サイズ付きで凍結永続化され、リモート書き込み後は `read-back / reconciliation` を経て `local finalization`（新規チケット作成後は同一ファイルを既存チケット更新用へ書換/リネーム）で完了する。
- Validation or tests: `src/test/ticketSyncService.test.ts`, `src/test/uploadSpoolStore.test.ts`（`xvfb-run -a pnpm test` で通過確認済み）、および `src/test/live/` 配下の実 Redmine テスト（`(unverified)`）。

### 5. Brownfield Ratchet と静的ガードレール検証

- Entry point (`path` + symbol): `verification/verify-cli.mjs` (`package.json` `scripts.verify`)
- Key files (`path` + symbol):
  - `.dependency-cruiser.cjs` (`forbidden`)
  - `eslint.config.mjs`, `sgconfig.yml`, `rules/*.yml`, `rule-tests/*-test.yml`
  - `src/layers/extension-host/features/delete-redmine-items/index.ts` (`DashboardDeletionService`)
  - `src/layers/extension-host/features/change-ticket-project/index.ts` (`changeTicketProject`)
  - `src/layers/extension-host/features/open-in-browser/index.ts` (`openBrowserIssue`)
  - `src/packages/framework-core/index.ts` (`scheduleTask`)
- Flow:
  1. `src/layers/extension-host/features/<id>/` に配置された新機能は `index.ts` のみを公開 API とし、`internal/` への外部参照やレガシー層（`src/app/`, `src/views/` 等）への依存を `.dependency-cruiser.cjs` が遮断する。
  2. `ast-grep` ルールにより、レイヤー内の生タイマー API（`framework-core` の `scheduleTask` を使用）、生 `console.*`、ファイル単位 `@ts-*` 抑制、空虚なテストアサーションを検出する。
  3. `pnpm run verify` は型チェック・Lint（ESLint + `depcruise` + `ast-grep`）・ビルド・`verification/feature-map.json` の整合性を一括検証する。
- Validation or tests: `pnpm run lint` / `pnpm run verify`（通過確認済み）。また `verification/feature-map.json` には利用者の主要操作として 6 機能（`connection`, `ticket-browsing`, `ticket-editing`, `comments`, `offline-sync`, `editor-defaults`）と各性能予算（既定: 起動 `5000ms`、操作 `2000ms`、描画 `16ms`）・検証スクリプト群が登録されている。

## Key Files And Symbols

| File + Symbol | Why it matters |
|---|---|
| `src/extension.ts` (`activate`) | 拡張機能の全コンポーネント初期化・登録と設定変更リスナーの起点。 |
| `src/redmine/client.ts` (`requestJson`, `runWithConnectionScope`) | 接続スコープ分離・HTTPS 検証・API キー付与・タイムアウト/サイズ上限付き HTTP 通信の唯一の中核。 |
| `src/config/apiKeyStore.ts` (`initializeApiKeyStore`, `resolveApiKeyForScope`) | 接続スコープハッシュ単位で `SecretStorage` に API キーを隔離保存・取得する。 |
| `src/config/connectionScope.ts` (`getConnectionScope`, `getConnectionScopeHash`) | URL 表記揺れを吸収し、ストア・認証情報のスコープ境界を決定する。 |
| `src/dashboard/DashboardWebviewProvider.ts` (`DashboardWebviewProvider`) | Dashboard Webview のライフサイクル管理と Extension Host 間の双方向通信入口。 |
| `src/dashboard/DashboardMessageRouter.ts` (`DashboardMessageRouter.route`) | Webview からの信頼できない入力を境界で検証し、不正メッセージを遮断する。 |
| `src/dashboard/DashboardController.ts` (`DashboardController`) | Dashboard の 4 タブ状態管理と各業務サービス・削除機能の調停役。 |
| `src/app/syncEngine.ts` (`SyncEngine`) | チケットおよびコメント同期の統一アプリケーションファサード。 |
| `src/app/ticketSync/syncCoordinator.ts` (`SyncCoordinator.sync`) | 削除ガード・スコープ実行・生成世代チェック・復旧フローを統合する同期調停者。 |
| `src/app/ticketSync/syncStateMachine.ts` (`ALLOWED_TRANSITIONS`, `applyGenericTransition`) | 同期フェーズの許容遷移と `commit_unknown`/補償時のエフェクト保持を規定する。 |
| `src/views/offlineSyncStore.ts` (`listSyncOperations`, `initializeOfflineSyncStore`) | 接続スコープ別の未同期キュー・リビジョン・エフェクト台帳の永続化ファサード。 |
| `src/app/ticketSync/uploadSpoolStore.ts` (`DurableUploadSpoolStore`) | 添付ファイル・貼り付け画像を再起動耐性のあるスプールへ凍結保存する。 |
| `src/layers/extension-host/features/delete-redmine-items/index.ts` (`DashboardDeletionService`) | 新レイヤー構造の模範リファレンス（[AGENTS.md](../AGENTS.md) で参照指定）。 |
| `src/utils/redmineLogger.ts` (`logOperation`) | `OutputChannel("Redmine Client")` への構造化運用ログ出力ユーティリティ。 |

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
- Logging/observability: `src/utils/redmineLogger.ts` の `logOperation` が VS Code `OutputChannel("Redmine Client")` へタイムスタンプ・操作種別・`issue_id`・`project_id`・`response_status`・`error_type` 等を出力する（機密値出力禁止の詳細は [agents/rules/logging-and-secrets.md](../agents/rules/logging-and-secrets.md)）。

## Testing Strategy

- Test locations:
  - Extension Host 単体・統合テスト: `src/test/`（215 個の `.test.ts` ファイル。通常の `vscode-test` では `src/test/live/` 配下の 16 ファイルを除外し、モック/ローカルフィクスチャで実行する設定が `docs/development.md` に記載されている）
  - ライブ / E2E テスト: `src/test/live/`（16 ファイル、`docker/redmine/compose.yml` + `scripts/redmine-test-env.cjs` + `scripts/run-live-redmine-tests.cjs`）
  - Dashboard UI テスト: `scripts/check-dashboard-ui.cjs`（ブラウザ上で UI 描画と操作を検証）
  - ガードレールテスト: `rule-tests/*-test.yml`（`ast-grep test`）および `verification/verify-cli.mjs`
- What is well covered: 同期エンジン・ステートマシン遷移、オフラインキュー永続化・復旧、競合解決、API キーのスコープ分離、画像アップロードスプール、Dashboard プロトコル検証、新規レイヤー機能（削除・プロジェクト変更等）がテストファイル群として整備されている。
- Gaps or unknowns: `pnpm run verify`（`typecheck`, `lint`, `build:all`）および `xvfb-run -a pnpm test`（`1819 passing`）は通過を確認済みだが、Dashboard UI ブラウザ検証（`pnpm run test:dashboard-ui`）・Docker Redmine E2E（`pnpm run test:e2e`）は未実行。なおヘッドレス Linux 環境では Electron / Chromium のサンドボックス制限回避（`xvfb-run` や `--no-sandbox` 系環境変数）が必要になる点が `.github/workflows/ci.yml` および `agents/rules/project-invariants.md` に明記されている。
- Recommended validation commands:
  - `pnpm run verify`
  - `pnpm run lint`
  - `pnpm run typecheck`
  - `xvfb-run -a pnpm test`
  - `pnpm run test:dashboard-ui` `(unverified)`
  - `pnpm run test:e2e` `(unverified)`

## Risks, Gaps, And Open Questions

| Item | Evidence or `[Inference]` | Follow-up |
|---|---|---|
| 新レイヤーへの完全移行ロードマップ | 事実: `src/layers/extension-host/features/` に 4 機能が存在する一方、`src/layers/webview/features/` は `.gitkeep` のみで主力実装は `src/dashboard/`, `src/app/`, `src/views/`, `src/redmine/`, `src/config/`, `src/commands/` に残存している。 | Phase 1（`contracts` / `framework-core` / `layers/webview` 最小スライス）→ Phase 2（`config` / `redmine`）→ Phase 3（`app` / `views` 同期コア）→ Phase 4（`dashboard` / `commands`）の順で段階的に完全移行を進める。 |
| 他のブラウンフィールド資産内の `any` 型・生ロギング残存 | 事実: `src/app/syncEngine.ts` の `any` 除去および `src/extension.ts` の `console.error` → `logOperation` 統一は完了済みだが、`src/app/ticketSync/`（`ticketUpdateHandler.ts` 等）や一部テストには `any` が残存している。 | 完全移行フェーズ（Phase 3 以降）に合わせて順次 `any` を除去し、ロギングを `logOperation` へ統一する。 |
| Dashboard UI / 実 Redmine E2E テスト未実行 | 事実: `pnpm run verify` および `xvfb-run -a pnpm test`（`1819 passing`）は通過したが、`pnpm run test:dashboard-ui` と `pnpm run test:e2e` は未実行（`(unverified)`）。 | UI 変更時・リリース前に `pnpm run test:dashboard-ui` および必要に応じて `pnpm run test:e2e` を実行する。 |

## Suggested Reading Order

1. [README.ja.md](../README.ja.md) / [AGENTS.md](../AGENTS.md) — 全体機能・開発ルール・禁止事項の把握
2. [docs/README.md](README.md) & [agents/rules/project-invariants.md](../agents/rules/project-invariants.md) — 仕様の正本インデックスと同期/認証の不変条件
3. `src/extension.ts` (`activate`) — 起動シーケンスと全モジュールの結線
4. `src/redmine/client.ts` (`requestJson`) & `src/config/apiKeyStore.ts` (`initializeApiKeyStore`) — Redmine 通信と接続スコープ別認証
5. `src/dashboard/DashboardWebviewProvider.ts` & `src/dashboard/DashboardMessageRouter.ts` — Webview 境界と Dashboard 制御
6. `src/app/ticketSync/syncCoordinator.ts` (`SyncCoordinator`) & `src/app/ticketSync/syncStateMachine.ts` (`ALLOWED_TRANSITIONS`) — 同期ライフサイクルと障害復旧の中核
7. `src/layers/extension-host/features/delete-redmine-items/index.ts` & `.dependency-cruiser.cjs` — 新規機能実装の参照パターンと境界ルール

## Manual Notes (Preserved on Refresh)

<!-- Human-written notes in this section are preserved when refreshing docs/project-understanding.md. -->
