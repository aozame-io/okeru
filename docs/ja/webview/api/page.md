# ページで使う関数

すべて `@okeru/webview/page` から import します。ブラウザでは何も起こらないので、同じビルドをウィンドウとブラウザの両方で使えます。

| 関数                                  | 必要な `--allow`       | 説明                                                                                         |
| ------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------- |
| `isInWindow()`                        |                        | ページが okeru のウィンドウで開かれているかどうかを返す                                      |
| `setMenu(menus)`                      |                        | [メニュー](../menus.md)を設定する                                                            |
| `showContextMenu(event, items)`       |                        | クリックした位置に[右クリックメニュー](../menus.md#右クリックメニュー)を開く                 |
| `setTray(tray)`                       | `tray`                 | [トレイ](../tray.md)にアイコンを表示する。`null` を渡すと削除する                            |
| `setWhenClosed(what)`                 | `'tray'` のとき `tray` | [最後のウィンドウを閉じたときの動作](../closing.md)を、`'quit'`、`'dock'`、`'tray'` から選ぶ |
| `setShortcuts(keys)`                  | `shortcuts`            | [グローバルショートカット](../shortcuts.md)を登録し、登録できなかったキーを返す              |
| `opensAtLogin()`                      | `login`                | [ログイン時の自動起動](../login.md)が有効かどうかを返す                                      |
| `setOpensAtLogin(wanted, { hidden })` | `login`                | ログイン時の自動起動を設定する。`hidden` を指定すると、ウィンドウを表示せずに起動する        |
| `showWindow()`                        |                        | ウィンドウを最前面に表示する                                                                 |
| `hideWindow()`                        | `tray`                 | ウィンドウを隠す。アプリは動作を続ける                                                       |

`isInWindow()` 以外の関数は Promise を返します。必要な権限を指定していない場合は、`NotAllowedError` で失敗します。

ファイル、通知、クリップボード、カメラなどは、Web 標準と同じ名前の API で使えます。詳しくは[ウィンドウで使える機能](../in-the-window.md)と[権限の指定](../permissions.md)を参照してください。
