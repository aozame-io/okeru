# ページで使う関数

すべて `@okeru/webview/page` から import します。`startPwa()` や `keepAwake()` など、[`@okeru/pwa` のページ用の関数](../../pwa/api/page.md)もすべて含まれているので、アプリで必要な import はこれだけです。

同じビルドを、ウィンドウとブラウザの両方で使えます。ブラウザでは、`@okeru/pwa` の関数は通常どおり動作し、次の表の関数は何もしません。ただし、`pasteIntoOtherApp()` はテキストのコピーだけを行い、`preventSleep({ screen: true })` は画面が消えるのを防ぎます。

次の関数は、ブラウザではエラーになります。`sendToWindow()` は送れていない内容を消してしまわないため、`callHelper()` とプログラムを実行する関数は結果を返す必要があるためです。

| 関数                                    | 必要な `--allow`       | 説明                                                                                                                                                         |
| --------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `isInWindow()`                          |                        | ページが okeru のウィンドウで開かれているかどうかを返す                                                                                                      |
| `appFetch(input, init)`                 |                        | [CORS の許可がなくても使える](../fetch.md) `fetch()`。[`connect`](../connect.md) で指定した接続先と通信できる。ブラウザでは通常の `fetch()` として動作する   |
| `setMenu(menus)`                        |                        | [メニュー](../menus.md)を設定する                                                                                                                            |
| `showContextMenu(event, items)`         |                        | クリックした位置に[右クリックメニュー](../menus.md#右クリックメニュー)を開く                                                                                 |
| `notify({ title, body, at })`           | `notifications`        | OS の[通知](../notifications.md)を、すぐに、または `at` の日時に表示する。`'on'` か `'refused'` を返す                                                       |
| `closeNotice(tag)`                      | `notifications`        | この `tag` の通知を消す。予約した通知も取り消す                                                                                                              |
| `setTray(tray)`                         | `tray`                 | [トレイ](../tray.md)にアイコンを表示する。`null` を渡すと削除する                                                                                            |
| `setWhenClosed(what)`                   | `'tray'` のとき `tray` | [最後のウィンドウを閉じたときの動作](../closing.md)を、`'quit'`、`'dock'`、`'tray'` から選ぶ                                                                 |
| `setShortcuts(keys)`                    | `shortcuts`            | [グローバルショートカット](../shortcuts.md)を登録し、登録できなかったキーを返す                                                                              |
| `checkShortcut(key)`                    | `shortcuts`            | [キーが空いているか](../shortcuts.md#キーが空いているか調べる)を調べ、`free`、`taken`、`unknown`、`unusable` のいずれかを返す                                |
| `opensAtLogin()`                        | `login`                | [ログイン時の自動起動](../login.md)が有効かどうかを返す                                                                                                      |
| `setOpensAtLogin(wanted, { hidden })`   | `login`                | ログイン時の自動起動を設定する。`hidden` を指定すると、ウィンドウを表示せずに起動する                                                                        |
| `pasteIntoOtherApp(text)`               | `paste`                | 直前に使っていたアプリに[貼り付ける](../paste.md)。貼り付けたかどうかを返す                                                                                  |
| `mayPaste()`                            | `paste`                | ほかのアプリへの貼り付けが、OS で許可されているかどうかを返す                                                                                                |
| `askToPaste(guide?)`                    | `paste`                | [設定画面の横に案内](../paste.md#設定画面の横に出る案内)を表示して、ユーザーに許可を求める。その時点の `mayPaste()` と同じ値を返す                           |
| `openSettings(what)`                    | `what` と同じ値        | [OS の設定画面](../permissions.md#os-の設定画面を開く)を開く。開ける画面があるかどうかを返す                                                                 |
| `hasCommand()`                          |                        | [ターミナルからアプリを開く](../command.md)コマンドが有効かどうかを返す                                                                                      |
| `setCommand(wanted)`                    |                        | コマンドを有効または無効にする。`command` オプションの指定が必要                                                                                             |
| `networkDevices(service, { wait })`     | `network`              | 同じネットワークにある、指定した種類の[機器](../devices.md)を返す。`wait` は待つ時間（ミリ秒）                                                               |
| `usbDevices()`                          | `usb`                  | [USB でつながっている機器](../devices.md#usb-の機器)を返す                                                                                                   |
| `bluetoothDevices()`                    | `bluetooth`            | [Bluetooth でペアリングした機器](../devices.md#bluetooth-の機器)と、接続の状態を返す                                                                         |
| `systemInfo()`                          |                        | [OS の種類、バージョン、CPU の種類](../computer.md)を返す。ブラウザでは `undefined` を返す                                                                   |
| `deviceInfo()`                          | `device`               | [パソコンの名前と IP アドレス](../computer.md#パソコンの名前と-ip-アドレス)を返す。ブラウザでは `undefined` を返す                                           |
| `systemLoad()`                          | `load`                 | 現在の[負荷と空き容量](../computer.md#負荷と空き容量)を返す。ブラウザでは `undefined` を返す                                                                 |
| `onSystemLoad(listener, { everyMs })`   | `load`                 | 負荷と空き容量を `everyMs` ミリ秒ごとに取得する。停止する関数を返す                                                                                          |
| `openApps()`                            | `apps`                 | [開いているアプリ](../computer.md#開いているアプリ)の一覧を返す                                                                                              |
| `preventSleep({ screen, onChange })`    | `awake`                | 戻り値の関数を呼び出すまで、[自動スリープを防ぐ](../awake.md)。`screen` を指定すると、画面も消えないようにする                                               |
| `powerInfo()`                           | `power`                | [バッテリー](../power.md)の残量と、電源に接続されているかどうかを返す                                                                                        |
| `onPowerChanged(listener, { everyMs })` | `power`                | 上の情報を、最初と変わるたびに `listener` に渡す。`everyMs` は確認する間隔（ミリ秒）。戻り値の関数を呼び出すと終了する                                       |
| `onSleepChanged(listener)`              | `power`                | [スリープ](../power.md#スリープ)の直前に `sleep`、復帰後に `wake` を `listener` に渡す                                                                       |
| `idleTime()`                            | `idle`                 | [操作されていない時間](../power.md#離席)を秒数で返す                                                                                                         |
| `screens()`                             |                        | [すべての画面](../display.md)のサイズと位置を返す                                                                                                            |
| `getSecret(name)`                       | `secrets`              | [保存したパスワードやトークン](../secrets.md)を返す。なければ `undefined` を返す                                                                             |
| `setSecret(name, text, { verify }?)`    | `secrets`              | パスワードやトークンを OS の保管場所に保存する。`null` を渡すと削除する。`verify` で[本人だけが取り出せる](../secrets.md)                                    |
| `canVerifyPerson()`                     | `identity`             | [本人確認](../verify.md)を使えるかどうかを返す                                                                                                               |
| `verifyPerson(reason)`                  | `identity`             | 本人確認を行い、`'verified'`、`'refused'`、`'unavailable'` のいずれかを返す                                                                                  |
| `showWindow()`                          |                        | ウィンドウを最前面に表示する                                                                                                                                 |
| `hideWindow()`                          | `tray`                 | ウィンドウを隠す。アプリは動作を続ける                                                                                                                       |
| `whyReloaded()`                         |                        | [クラッシュやフリーズ](../recovery.md)のあとに再読み込みされた理由（`'crashed'`、`'frozen'`）を返す。それ以外は `undefined`                                  |
| `showErrorLog()`                        |                        | [エラーのログ](../error-log.md)のファイルを Finder やエクスプローラーなどで表示する。まだなければ `false` を返す。`errorLog` の指定が必要                    |
| `callHelper(name, value, files)`        |                        | `--helper` でアプリに同梱した[独自のプログラム](../helper.md)を呼び出し、その結果を返す                                                                      |
| `getWindowBounds()`                     |                        | ウィンドウの[状態、位置、大きさ](../window-and-icon.md#大きさと位置)を返す                                                                                   |
| `setWindowState(state)`                 |                        | ウィンドウを `maximized`、`minimized`、`fullscreen`、`normal` のいずれかにする                                                                               |
| `setTitleBarHeight(height)`             |                        | [自分で描画するタイトルバー](../title-bar.md)の高さを設定する。`0` を渡すとボタンも消す                                                                      |
| `setAlwaysOnTop(wanted)`                | `top`                  | ウィンドウを[常に手前に表示する](../window-and-icon.md#常に手前に表示する)かどうかを設定する                                                                 |
| `openWindow(address, options)`          |                        | アプリのページを[別のウィンドウ](../tabs.md)で開き、ウィンドウの id を返す。`left`、`top`、`width`、`height` で位置と大きさを、`data` で渡すデータを指定する |
| `onSent(receiver)`                      |                        | ほかのウィンドウから送られたデータを受け取る                                                                                                                 |
| `sendToWindow(id, data)`                |                        | ほかのウィンドウにデータを送り、相手が受け取るまで待つ                                                                                                       |
| `windowId()`                            |                        | このウィンドウの id を返す                                                                                                                                   |
| `appWindows()`                          |                        | アプリのすべてのウィンドウの `id`、`title`、`isOwn` を返す                                                                                                   |
| `onWindowsChanged(listener)`            |                        | ウィンドウが開いたとき、閉じたとき、タイトルが変わったときに通知する。戻り値の関数で解除する                                                                 |
| `droppedAt(event)`                      |                        | `dragend` で使い、アプリのウィンドウの外で[タブを放した位置](../tabs.md#ドラッグで移す)を返す                                                                |
| `setProgress(part)`                     | `badge`                | アイコンに[進み具合](../window-and-icon.md#アイコンの数字と進み具合)を表示する。`null` を渡すと消す                                                          |
| `runCommand(program, args, options)`    | `any-command`          | [プログラムを実行](../commands.md)し、終了するまで待つ                                                                                                       |
| `runInShell(line, options)`             | `any-command`          | 1 行のコマンドをシェルで実行する                                                                                                                             |
| `startCommand(program, args, options)`  | `any-command`          | プログラムを起動し、入出力をストリームで返す                                                                                                                 |
| `openTerminal(options)`                 | `any-command`          | ユーザーのシェルを[ターミナル](../commands.md#ターミナルの表示)で起動する                                                                                    |

`isInWindow()`、`windowId()`、`preventSleep()` と、`on` で始まる関数以外は、Promise を返します。必要な権限を指定していない場合は、`NotAllowedError` で失敗します。エラーメッセージに、`allow` に追加する権限の名前が表示されます。`preventSleep()` と `on` で始まる関数は、終了するための関数を返し、権限がない場合はその場で例外を投げます。`runCommand()` と `startCommand()` は、[`mayRun`](../commands.md#実行できるコマンドの限定) に指定したコマンドであれば `any-command` がなくても使えます。

ファイル、通知、クリップボード、カメラなどは、Web 標準と同じ名前の API で使えます。詳しくは[ウィンドウで使える機能](../in-the-window.md)と[権限の指定](../permissions.md)を参照してください。
