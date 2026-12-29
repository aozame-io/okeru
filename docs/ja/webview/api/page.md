# 画面で使うもの

どれも `@okeru/webview/page` から読み込みます。ブラウザでは何もしないので、ビルドは 1 つで両方に使えます。

| 関数                                  | 要る `--allow` | 働き                                                                |
| ------------------------------------- | -------------- | ------------------------------------------------------------------- |
| `isInWindow()`                        |                | 自分の窓の中かどうか                                                |
| `setMenu(menus)`                      |                | [メニュー](../menus.md)を出す                                       |
| `setTray(tray)`                       | `tray`         | [トレイ](../tray.md)に絵を出す。`null` で消す                       |
| `setShortcuts(keys)`                  | `shortcuts`    | [どこでも効くキー](../shortcuts.md)を決める。取れなかったものが返る |
| `opensAtLogin()`                      | `login`        | [ログインしたときに開く](../login.md)設定かどうか                   |
| `setOpensAtLogin(wanted, { hidden })` | `login`        | それを変える。`hidden` なら、窓を出さずに始まる                     |
| `showWindow()`                        |                | 窓を前に出す                                                        |
| `hideWindow()`                        | `tray`         | 窓を隠す。アプリは動き続ける                                        |

`isInWindow()` のほかは、Promise を返します。使うと言っていないものは、`NotAllowedError` で失敗します。

ファイル・通知・クリップボード・カメラなどは、Web の名前のまま使います: [窓の中で使えるもの](../in-the-window.md)、[使うと言っておくもの](../permissions.md)
