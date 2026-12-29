# ページで使う関数

すべて `@okeru/webview/page` から import します。ブラウザでは何も起こらないので、同じビルドをウィンドウとブラウザの両方で使えます。ただし `sendToWindow()` は、送れていない内容を消してしまわないように、ブラウザでは失敗します。

| 関数                                  | 必要な `--allow` | 説明                                                                                                                                                         |
| ------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `isInWindow()`                        |                  | ページが okeru のウィンドウで開かれているかどうかを返す                                                                                                      |
| `setMenu(menus)`                      |                  | [メニュー](../menus.md)を設定する                                                                                                                            |
| `setTray(tray)`                       | `tray`           | [トレイ](../tray.md)にアイコンを表示する。`null` を渡すと削除する                                                                                            |
| `setShortcuts(keys)`                  | `shortcuts`      | [グローバルショートカット](../shortcuts.md)を登録し、登録できなかったキーを返す                                                                              |
| `opensAtLogin()`                      | `login`          | [ログイン時の自動起動](../login.md)が有効かどうかを返す                                                                                                      |
| `setOpensAtLogin(wanted, { hidden })` | `login`          | ログイン時の自動起動を設定する。`hidden` を指定すると、ウィンドウを表示せずに起動する                                                                        |
| `showWindow()`                        |                  | ウィンドウを最前面に表示する                                                                                                                                 |
| `hideWindow()`                        | `tray`           | ウィンドウを隠す。アプリは動作を続ける                                                                                                                       |
| `getWindowBounds()`                   |                  | ウィンドウの[状態、位置、大きさ](../window-and-icon.md#大きさと位置)を返す                                                                                   |
| `setWindowState(state)`               |                  | ウィンドウを `maximized`、`minimized`、`fullscreen`、`normal` のいずれかにする                                                                               |
| `setAlwaysOnTop(wanted)`              | `top`            | ウィンドウを[常に手前に表示する](../window-and-icon.md#常に手前に表示する)かどうかを設定する                                                                 |
| `openWindow(address, options)`        |                  | アプリのページを[別のウィンドウ](../tabs.md)で開き、ウィンドウの id を返す。`left`、`top`、`width`、`height` で位置と大きさを、`data` で渡すデータを指定する |
| `onSent(receiver)`                    |                  | ほかのウィンドウから送られたデータを受け取る                                                                                                                 |
| `sendToWindow(id, data)`              |                  | ほかのウィンドウにデータを送り、相手が受け取るまで待つ                                                                                                       |
| `windowId()`                          |                  | このウィンドウの id を返す                                                                                                                                   |
| `appWindows()`                        |                  | アプリのすべてのウィンドウの `id`、`title`、`isOwn` を返す                                                                                                   |
| `onWindowsChanged(listener)`          |                  | ウィンドウが開いたとき、閉じたとき、タイトルが変わったときに通知する。戻り値の関数で解除する                                                                 |
| `droppedAt(event)`                    |                  | `dragend` で使い、アプリのウィンドウの外で[タブを放した位置](../tabs.md#ドラッグで移す)を返す                                                                |

`isInWindow()`、`windowId()`、`onSent()`、`onWindowsChanged()` 以外の関数は Promise を返します。必要な権限を指定していない場合は、`NotAllowedError` で失敗します。

ファイル、通知、クリップボード、カメラなどは、Web 標準と同じ名前の API で使えます。詳しくは[ウィンドウで使える機能](../in-the-window.md)と[権限の指定](../permissions.md)を参照してください。
