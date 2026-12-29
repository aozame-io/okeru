# ページで使う関数

すべて `@okeru/webview/page` から import します。ブラウザでは、`pasteIntoOtherApp()` がコピーだけをするほかは何も起こらないので、同じビルドをウィンドウとブラウザの両方で使えます。

| 関数                                  | 必要な `--allow` | 説明                                                                                                                               |
| ------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `isInWindow()`                        |                  | ページが okeru のウィンドウで開かれているかどうかを返す                                                                            |
| `setMenu(menus)`                      |                  | [メニュー](../menus.md)を設定する                                                                                                  |
| `setTray(tray)`                       | `tray`           | [トレイ](../tray.md)にアイコンを表示する。`null` を渡すと削除する                                                                  |
| `setShortcuts(keys)`                  | `shortcuts`      | [グローバルショートカット](../shortcuts.md)を登録し、登録できなかったキーを返す                                                    |
| `opensAtLogin()`                      | `login`          | [ログイン時の自動起動](../login.md)が有効かどうかを返す                                                                            |
| `setOpensAtLogin(wanted, { hidden })` | `login`          | ログイン時の自動起動を設定する。`hidden` を指定すると、ウィンドウを表示せずに起動する                                              |
| `pasteIntoOtherApp(text)`             | `paste`          | 直前に使っていたアプリに[貼り付ける](../paste.md)。貼り付けたかどうかを返す                                                        |
| `mayPaste()`                          | `paste`          | ほかのアプリへの貼り付けが、OS で許可されているかどうかを返す                                                                      |
| `askToPaste(guide?)`                  | `paste`          | [設定画面の横に案内](../paste.md#設定画面の横に出る案内)を表示して、ユーザーに許可を求める。その時点の `mayPaste()` と同じ値を返す |
| `openSettings(what)`                  | `what` と同じ値  | [OS の設定画面](../permissions.md#os-の設定画面を開く)を開く。開ける画面があるかどうかを返す                                       |
| `showWindow()`                        |                  | ウィンドウを最前面に表示する                                                                                                       |
| `hideWindow()`                        | `tray`           | ウィンドウを隠す。アプリは動作を続ける                                                                                             |

`isInWindow()` 以外の関数は Promise を返します。必要な権限を指定していない場合は、`NotAllowedError` で失敗します。

ファイル、通知、クリップボード、カメラなどは、Web 標準と同じ名前の API で使えます。詳しくは[ウィンドウで使える機能](../in-the-window.md)と[権限の指定](../permissions.md)を参照してください。
