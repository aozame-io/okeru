# 画面で使うもの

どれも `@okeru/pwa` から読み込みます。サーバーがページを描いている間は、何もしません。

`startPwa({ every, reload, worker })` は、サービスワーカーを動かします。何度呼んでも同じものが返ります。`every` と `reload` は[更新](../updates.md)にあります。オプションの `worker` で名前を変えたときは、`startPwa({ worker: '/worker.js' })` のように、ここにも場所を書きます。公開したあとで名前を変えてはいけません。前に来た人には、古い名前のものが残り続けます。

| `startPwa()` の中     | 働き                                                                       |
| --------------------- | -------------------------------------------------------------------------- |
| `get()`               | `{ way, installed, ready, online, copied }`                                |
| `subscribe(listener)` | 今と、変わるたびに関数を呼ぶ。返ってくる関数で止まる                       |
| `install()`           | [インストール](../install-button.md)するかを本人に聞く。したかどうかが返る |
| `update()`            | 読み直して[新しい版](../updates.md)にする                                  |
| `forget()`            | [その人について](../signing-in.md)残したものを消す                         |

`online` はブラウザの `navigator.onLine` の値です。実際にはつながらないのに `true` のことがあります。

| 関数                                     | 働き                                                                                   |
| ---------------------------------------- | -------------------------------------------------------------------------------------- |
| `outbox()`                               | [送り待ち](../sending.md#送り待ちを見せる): `get`・`subscribe`・`read`・`send`・`drop` |
| `onChanged(listener)`                    | 残した返事が[変わった](../api-answers.md)ことを知らせる                                |
| `onReceived(listener)`                   | [共有されたもの](../sharing.md)と、開いたファイルを渡す                                |
| `canPush()`                              | このブラウザで[通知](../notifications.md)が使えるか                                    |
| `startPush(publicKey)`                   | 許可をもらい、サーバーに要るものを返す                                                 |
| `stopPush()`                             | 通知を止める                                                                           |
| `keepAwake({ onChange })`                | [画面を点けたままにする](../keep-awake.md)                                             |
| `every(pause, task, { retry, timeout })` | 時計で決めて[くり返す](../always-open.md): `now`・`stop`                               |
| `toggleFullscreen()`                     | [全画面](../always-open.md#全画面にする)にする、または戻す                             |
| `openedAsApp()`                          | [アイコンから開いた](../always-open.md#アプリとして開いているか)か                     |
| `storageState()`                         | [置いてある量](../always-open.md#端末の空き): `usage`・`quota`・`persisted`            |
| `askPersist()`                           | 消さないようにブラウザに頼む                                                           |
