# ページで使う関数

すべて `@okeru/pwa` から import します。サーバーでのレンダリング中は何もしません。

`startPwa({ every, within, reload, worker, texts })` は、サービスワーカーを起動します。何度呼び出しても同じオブジェクトを返し、オプションは最初の呼び出しのものだけが使われます。`every` と `within` の単位は分です。`reload` も含め、詳しくは[更新](../updates.md)を参照してください。`texts` では、okeru が表示する文章を変更できます（[多言語対応](../languages.md#インストール手順)）。`texts` だけは、2 回目以降の呼び出しで渡したものも追加されます。ビルドのオプション `worker` でファイル名を変更した場合は、`startPwa({ worker: '/worker.js' })` のように、ここでもその URL を指定します。公開したあとでファイル名を変更しないでください。以前アクセスしたユーザーの端末には、古いファイル名のサービスワーカーが残り続けます。

| 戻り値のメソッド      | 説明                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------ |
| `get()`               | 現在の状態 `{ canInstall, way, installed, ready, version, until, online, copied }` を返す  |
| `subscribe(listener)` | 呼び出した時点と、状態が変わるたびにリスナーを呼び出す。購読を解除する関数を返す           |
| `install()`           | [インストール](../install-button.md)の確認か手順を表示し、インストールされたかどうかを返す |
| `update()`            | ページを再読み込みして[新しいバージョン](../updates.md)に切り替える                        |
| `forget()`            | [ユーザーの個人データ](../signing-in.md)のキャッシュを削除する                             |

`canInstall`、`way`、`installed` については[インストールボタン](../install-button.md)、`ready` と `until` については[更新](../updates.md)、`copied` については[サーバーがレンダリングするページ](../server-pages.md)を参照してください。

`version` は、新しいバージョンの番号です。取得できるのは[専用のウィンドウで動くアプリ](../../webview/updates.md)だけで、ブラウザでは `undefined` になります。

`online` は、ブラウザの `navigator.onLine` の値です。実際には通信できない状態でも `true` になることがあります。

| 関数                                            | 説明                                                                                                                                                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `outbox()`                                      | [送信待ちのデータ](../sending.md#送信待ちのデータを表示する)を扱う。`get`、`subscribe`、`read`、`send`、`drop` がある                                                                                  |
| `onChanged(listener)`                           | キャッシュしたレスポンスの[内容が変わった](../api-answers.md)ときに通知する                                                                                                                            |
| `onReceived(listener)`                          | [ほかのアプリから共有されたデータ](../sharing.md)や、アプリで開いたファイルを受け取る                                                                                                                  |
| `notify({ title, body, open })`                 | アプリを開いている間に、[通知](../notifications.md#ページから表示する)を表示する                                                                                                                       |
| `closeNotice(tag)`                              | この `tag` の通知を消す                                                                                                                                                                                |
| `canPush()`                                     | このブラウザで[通知](../notifications.md)を受け取れるかどうかを返す                                                                                                                                    |
| `startPush({ server, headers })`                | 通知の許可を求め、端末をサーバーに登録する。[状態](../notifications.md#2-ページにボタンを置く)を返す。代わりに公開鍵を渡すと、サーバーに必要な情報を返す                                               |
| `renewPush({ headers })`                        | 許可を求めずに状態を返し、端末の現在の送信先をサーバーに伝える                                                                                                                                         |
| `stopPush()`                                    | 通知の受け取りをやめ、サーバーに伝える                                                                                                                                                                 |
| `keepAwake({ onChange })`                       | [画面のスリープを防ぐ](../keep-awake.md)                                                                                                                                                               |
| `every(pause, task, { first, retry, timeout })` | 時刻に合わせて処理を[繰り返す](../always-open.md)。`now`、`stop` がある。時間の単位はすべてミリ秒                                                                                                      |
| `createTask((signal, ...given) => result)`      | 時間のかかる処理の状態 `{ isRunning, value, error }` を管理し、[どのフレームワークでも表示できる](../../webview/rust.md#reactvuesvelte-で表示する)ようにする。`get`、`subscribe`、`run`、`stop` がある |
| `toggleFullscreen()`                            | ページの[全画面表示](../always-open.md#全画面で表示する)を切り替える                                                                                                                                   |
| `openedAsApp()`                                 | ページが[アイコンから開かれた](../always-open.md#アプリとして開かれているかを判定する)かどうかを返す                                                                                                   |
| `storageState()`                                | [ストレージの使用状況](../always-open.md#端末のストレージ)を返す。`usage`、`quota`、`persisted` がある                                                                                                 |
| `askPersist()`                                  | ストレージのデータを自動で削除しないよう、ブラウザに要求する                                                                                                                                           |
