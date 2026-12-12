# 保存とオフライン同期

## 操作の入口

`redmine-client.offlineSyncMode` の `auto` は新規・既存チケットとコメントの保存内容をキューに記録して同期を試み、`manual` は後で同期できるようキューに記録します。新規チケットの作成が HTTP 403 で拒否された場合、保存や一括同期では再送せず、原因を解消した後に Unsynced から「再同期」を選びます。Dashboard の Unsynced、エディタおよびコマンドパレットの同期操作から明示的に同期できます。キューの対象は既存チケット更新、新規チケット、コメント追加・更新です。

保存時は文書の種類に応じて変更を分類し、同じ文書の保存要求を直列化します。保存処理で得た入力と実行中の同期の所有関係を維持します。リモート書き込み中に次の編集を保存した場合は、現在実行中の入力を維持し、後続の編集を別の意図として保持します。

保存の入口は [保存同期](../../src/app/saveSyncExecutor.ts) です。文書種別ごとのローカル処理は [チケット](../../src/app/saveSyncLocalTicket.ts) と [コメント](../../src/app/saveSyncLocalComment.ts)、自動同期と結果の処理は [自動同期](../../src/app/saveSyncAutoSync.ts) が扱います。[自動・手動モード](../../src/test/saveSyncExecutorAutoMode.test.ts) と [保存の直列化](../../src/test/stabilizeDashboard013SaveSerialization.test.ts) で検証します。

[エディターイベント](../../src/app/editorEventController.ts) は、表示更新を [文書変更のスケジューラー](../../src/app/editorDocumentChangeScheduler.ts) に URI ごとに登録します。アクティブエディターの切り替え時は保留中の表示更新を実行し、文書を閉じたときは対象 URI の予約を取り消します。保存イベントは保存同期を起動します。URI ごとの隔離と予約の取り消しは [スケジューラーテスト](../../src/test/editorDocumentChangeScheduler.test.ts) で確認します。

Dashboard の Unsynced には、現在の接続先に属する未保存の編集、ローカル下書き、同期キュー、同期中・復旧待ちの項目を1行コンパクト形式で表示し、詳細や理由はツールチップで参照できます。各行から「同期／再同期」「開く／編集」「破棄」「同期を中止」を直接実行でき、チェックボックスによる複数選択と「選択を同期」「選択を破棄」の一括操作（復旧待ち・同期中の項目は選択不可、一括破棄は接続先・件数を示した1回の確認モーダルで実行）も利用できます。同じ変更は1件にまとめ、キュー登録後に加わった未保存の編集は別に表示します。キュー登録前の変更は「開く」で元のエディターを開き、既存の編集・保存操作で処理します。元のエディターを開けない場合は理由をツールチップで表示し、内容が残っていれば読み取り専用で開けます。「すべて同期」の対象は同期キューの項目です。

読み取り専用で確認できるローカルの既存チケット、未投稿コメント、既存コメント編集の下書きは、Unsynced の「下書きを破棄」で個別に消せます。確認には対象のチケット番号と、該当する場合はコメント番号を表示します。承認後に接続先、対象、内容を照合し、関連する未保存の編集や進行中の同期がある場合は中止します。表示上同じ項目にまとまった同一内容の下書きも破棄します。変更元のスナップショット、別の変更、同期キュー、復旧記録、Markdown ファイル、Redmine 上のデータは保持されます。破棄後は未同期の一覧と件数を更新します。結果の通知は、Dashboard の表示幅に合わせて枠内で折り返します。

## 永続状態

- `connectionScope` ごとにキューを分離します。更新は scope transaction 内で最新状態を読み取り、操作 ID・バージョン・世代などを照合し、候補を更新・永続化してからメモリに公開します。保存に失敗した場合は旧状態を維持します。
- トランザクション候補と公開 snapshot は、ネストした Effect や `RequestSnapshot` の変更が保存前の状態に波及しないよう分離します。通常の操作更新は `mutateOfflineSyncQueueAsync()` を経由します。
- 旧キュー、操作形式、世代情報を読み込む移行経路を維持します。以後の遷移では古い `revision` や `attemptGeneration` のコールバック、再試行、完了処理を永続化前に拒否します。

保存形式と旧データの変換は [キューの形式変換](../../src/views/offlineSyncQueueCodec.ts)、キューの読み込み・更新・移行の直列化は [ストレージ](../../src/views/offlineSyncQueueStorage.ts) が扱います。[状態遷移](../../src/views/offlineSyncLifecycle.ts) はスコープ、操作、バージョン、実行段階を更新時に照合します。

## リモート書き込みと完了

1. 操作の入力と書き込みに必要な [添付の識別情報](attachments.md) を確定します。
2. リモート書き込みを開始します。Primary Operation の phase と Primary Effect の状態は `SyncOperationRepository.transitionPrimaryRemoteWrite` で原子的に遷移します。
3. Redmine から結果を再取得し、受理済みの内容とローカル状態を照合します。
4. ローカル文書と下書きの確定を行います。後続編集があれば確定した内容を基準に反映します。ローカルの確定に失敗した場合も書き込み結果を保持し、[復旧](sync-recovery.md) に引き継ぎます。

Effect の進行は単調かつ冪等にします。補償として定義した遷移でのみ `planned` への巻き戻しを扱います。書き込みの受理後からローカル確定までの間も、Unsynced に復旧対象を表示します。

[Primary 遷移](../../src/app/ticketSync/syncPrimaryRemoteTransition.ts) は操作と Effect の遷移候補を同時に計算し、同期リポジトリは双方を一度の更新で保存します。[世代照合](../../src/app/ticketSync/syncAttemptGenerationRepository.ts) は試行中のリポジトリ呼び出しに開始時の世代を渡します。[Effect の状態遷移](../../src/app/syncEffects/effectTransition.ts) と [試行終了の判定](../../src/app/syncEffects/attemptClosure.ts) は、保存やリモート操作を行わずに遷移結果を決めます。

実装は [保存キュー](../../src/app/saveSyncQueue.ts)、[同期エンジン](../../src/app/syncEngine.ts)、[コーディネーター](../../src/app/ticketSync/syncCoordinator.ts)、[同期リポジトリ](../../src/app/ticketSync/syncRepository.ts)、[永続ストア](../../src/views/offlineSyncStore.ts) を参照してください。検証は [ストアのトランザクション](../../src/test/offlineSyncStoreTransactions.test.ts)、[世代](../../src/test/syncAttemptGenerationM01toM10.test.ts)、[ローカル確定の復旧](../../src/test/syncLocalFinalizationRecovery.test.ts) を参照してください。

## 新規チケットの作成と通知

新規チケットのステータス指定が空の場合は、ステータス一覧を取得せず `status_id` を省略します。YAML フロントマターの `mode` が省略されていても同じです。指定時は一覧から ID を解決し、取得に失敗した場合は作成しません。許可された明示的再試行で凍結済みリクエストを送るときは、ステータス一覧を再取得しません。

一括同期で一覧取得または作成が HTTP エラーになった場合は、操作名と HTTP ステータスを結果通知に表示します。ほかの項目が成功した場合も失敗した項目の診断を表示します。Dashboard から実行した場合は Dashboard の結果通知に集約します。認証情報、リクエスト本文、応答本文は診断に含めません。作成 POST の HTTP 503 は `commit_unknown` として保存し、復旧待ちを表示します。

検証は [作成時の HTTP 診断](../../src/test/ticketSyncService.test.ts) と [Dashboard の同期結果と再同期](../../src/test/dashboardSyncFeedback.test.ts) を参照してください。
