# ページで使う関数

すべて `@okeru/webview/page` から import します。ブラウザでは何も起こらないので、同じビルドをウィンドウとブラウザの両方で使えます。

| 関数                                  | 必要な `--allow` | 説明                                                                                                          |
| ------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------- |
| `isInWindow()`                        |                  | ページが okeru のウィンドウで開かれているかどうかを返す                                                       |
| `setMenu(menus)`                      |                  | [メニュー](../menus.md)を設定する                                                                             |
| `setTray(tray)`                       | `tray`           | [トレイ](../tray.md)にアイコンを表示する。`null` を渡すと削除する                                             |
| `setShortcuts(keys)`                  | `shortcuts`      | [グローバルショートカット](../shortcuts.md)を登録し、登録できなかったキーを返す                               |
| `opensAtLogin()`                      | `login`          | [ログイン時の自動起動](../login.md)が有効かどうかを返す                                                       |
| `setOpensAtLogin(wanted, { hidden })` | `login`          | ログイン時の自動起動を設定する。`hidden` を指定すると、ウィンドウを表示せずに起動する                         |
| `systemInfo()`                        |                  | [OS の種類、バージョン、CPU の種類](../computer.md)を返す。ブラウザでは `null` を返す                         |
| `deviceInfo()`                        | `device`         | [パソコンの名前と IP アドレス](../computer.md#パソコンの名前と-ip-アドレス)を返す。ブラウザでは `null` を返す |
| `systemLoad()`                        | `load`           | 現在の[負荷と空き容量](../computer.md#負荷と空き容量)を返す。ブラウザでは `null` を返す                       |
| `watchSystemLoad(tell, { every })`    | `load`           | 負荷と空き容量を繰り返し取得する。停止する関数を返す                                                          |
| `openApps()`                          | `apps`           | [開いているアプリ](../computer.md#開いているアプリ)の一覧を返す                                               |
| `showWindow()`                        |                  | ウィンドウを最前面に表示する                                                                                  |
| `hideWindow()`                        | `tray`           | ウィンドウを隠す。アプリは動作を続ける                                                                        |

`isInWindow()` と `watchSystemLoad()` 以外の関数は Promise を返します。必要な権限を指定していない場合は、`NotAllowedError` で失敗します。`watchSystemLoad()` は、呼び出したときに `NotAllowedError` をスローします。

ファイル、通知、クリップボード、カメラなどは、Web 標準と同じ名前の API で使えます。詳しくは[ウィンドウで使える機能](../in-the-window.md)と[権限の指定](../permissions.md)を参照してください。
