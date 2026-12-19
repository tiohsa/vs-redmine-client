# 開発と検証

拡張の起動点は [src/extension.ts](../src/extension.ts) です。Extension Host で接続先と永続ストアを初期化し、同期・エディタイベント・コマンド・ビューを登録します。Dashboard は Webview と Extension Host のプロトコルで通信します。

新規機能の配置と公開 API は [AGENTS.md](../AGENTS.md) に従います。[参照機能](../src/layers/extension-host/features/delete-redmine-items/index.ts) と [依存境界ルール](../.dependency-cruiser.cjs) で実際に適用される境界を確認できます。

[コマンド登録の入口](../src/layers/extension-host/entry-points/commandRegistry.ts) は、既存の登録順で機能別の登録処理を呼び出します。利用できるコマンド ID は [マニフェスト](../package.json) と [機能マップ](../verification/feature-map.json) を参照してください。

| 確認対象 | コマンド |
| --- | --- |
| 統合検証（型チェック・静的解析・ビルド・機能マップ検証） | `pnpm run verify` |
| TypeScript の型 | `pnpm run typecheck` |
| ESLint・依存境界 (`depcruise`)・`ast-grep` | `pnpm run lint` |
| webpack ビルド | `pnpm run compile` |
| Extension Host のテスト | `pnpm test` |
| Docker で Redmine を起動する E2E | `pnpm run test:e2e` |
| Dashboard のブラウザー検証 | `pnpm run test:dashboard-ui` |

実 Redmine を使う E2E はローカルで実行します。GitHub Actions の CI と Release は通常の Extension Host テスト設定を使い、Docker E2E と実 Redmine 向けの復旧テストを実行対象から外しています。

コマンドやビューを追加した場合は [機能マップ](../verification/feature-map.json) を更新します。主要操作が変わる場合は、操作に対応するセレクター、確認条件、テストも更新します。

`pnpm run lint` は以下をまとめて検証します：
- ESLint: ルール逸脱・ファイル単位の `eslint-disable` 禁止・テスト内の `**/internal/**` import 禁止・`skip`/`only`/`todo` 禁止
- `dependency-cruiser`: レイヤー間越境、Webview からのホスト/Node API 参照、`*/internal/*` や `index.ts` バイパス、新規レイヤーの循環依存の禁止
- `ast-grep`: ルール単体テスト (`ast-grep test`) とスキャン (`ast-grep scan`: ファイル単位 `@ts-*` 抑制禁止、レイヤー層の生 `console.*` / 生タイマー API 禁止、空虚なアサーション・1 引数 `assert.rejects`/`assert.throws` 禁止、`waitForTimeout` / XPath セレクター禁止)
- 2層防御ガードレール (`scripts/check-test-guardrails.mjs` / `.githooks/pre-commit`): テストファイルおよび `scripts/check-dashboard-ui.cjs` の禁止パターンを高速検証

実際の Redmine で同期を確認する場合は、[ライブ検証スクリプト](../scripts/run-live-redmine-tests.cjs) と [テストシナリオ](../src/test/live/) を参照してください。ライブ検証用に用意した環境で `pnpm run test:live-redmine` を実行します。通常の Extension Host テストの対象から `src/test/live/` を除外しています。専用コマンドではエディター操作・プロジェクト移動・子チケット・ブラウザ連携・クイックフィルター・`Editing` タブ・`followActiveEditor`・削除保護・複数選択一括操作・403 再同期・中止記録管理（`ticketActionsSync` / `dashboardViewsSync` / `safetyAndBatchSync`）も実行します。既定の出力先は `docs/reports/` です。

Docker Compose が利用できる環境では `pnpm run test:e2e` が Redmine を起動し、起動完了を待ってから共通データを登録します。各スイートが専用のプロジェクトとテストデータを登録し、終了時に削除します。Dashboard の操作だけを確認するには `REDMINE_LIVE_ONLY=dashboardWorkflow pnpm run test:e2e` を実行します。検証用コンテナとボリュームの削除には `pnpm run test:e2e:down` を使用します。

使用する Redmine イメージは環境変数 `REDMINE_IMAGE`（既定値: `redmine:6`）で切り替えられます。Redmine 7 で検証する場合は `REDMINE_IMAGE=redmine:7 pnpm run test:e2e` を実行してください。別バージョンのイメージへ切り替える際は、SQLite ボリュームの互換性エラーを防ぐため事前に `pnpm run test:e2e:down` で既存のコンテナとボリュームを削除してください。

画像付きコメントの同期復旧を個別に確認する場合は、先に `pnpm run test:e2e` で検証用の `e2e-seed` プロジェクトを作成します。テストをコンパイルし、検証用 Redmine の `REDMINE_SYNC_LIVE_URL` と `REDMINE_API_KEY` を環境変数に設定して `pnpm exec vscode-test --config .vscode-test-live-recovery.mjs` を実行します。
