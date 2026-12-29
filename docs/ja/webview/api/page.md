# ページで使う関数

すべて `@okeru/webview/page` から import します。ブラウザでは何も起こらないので、同じビルドをウィンドウとブラウザの両方で使えます。ただし、プログラムを実行する関数は結果を返せないため、ブラウザではエラーになります。

| 関数                                   | 必要な `--allow` | 説明                                                                                  |
| -------------------------------------- | ---------------- | ------------------------------------------------------------------------------------- |
| `isInWindow()`                         |                  | ページが okeru のウィンドウで開かれているかどうかを返す                               |
| `setMenu(menus)`                       |                  | [メニュー](../menus.md)を設定する                                                     |
| `setTray(tray)`                        | `tray`           | [トレイ](../tray.md)にアイコンを表示する。`null` を渡すと削除する                     |
| `setShortcuts(keys)`                   | `shortcuts`      | [グローバルショートカット](../shortcuts.md)を登録し、登録できなかったキーを返す       |
| `opensAtLogin()`                       | `login`          | [ログイン時の自動起動](../login.md)が有効かどうかを返す                               |
| `setOpensAtLogin(wanted, { hidden })`  | `login`          | ログイン時の自動起動を設定する。`hidden` を指定すると、ウィンドウを表示せずに起動する |
| `showWindow()`                         |                  | ウィンドウを最前面に表示する                                                          |
| `hideWindow()`                         | `tray`           | ウィンドウを隠す。アプリは動作を続ける                                                |
| `runCommand(program, args, options)`   | `any-command`    | [プログラムを実行](../commands.md)し、終了するまで待つ                                |
| `runInShell(line, options)`            | `any-command`    | 1 行のコマンドをシェルで実行する                                                      |
| `startCommand(program, args, options)` | `any-command`    | プログラムを起動し、入出力をストリームで返す                                          |
| `openTerminal(options)`                | `any-command`    | ユーザーのシェルを[ターミナル](../commands.md#ターミナルの表示)で起動する             |

`isInWindow()` 以外の関数は Promise を返します。必要な権限を指定していない場合は、`NotAllowedError` で失敗します。`runCommand()` と `startCommand()` は、[`commands`](../commands.md#実行できるコマンドの限定) に指定したコマンドであれば `any-command` がなくても使えます。

ファイル、通知、クリップボード、カメラなどは、Web 標準と同じ名前の API で使えます。詳しくは[ウィンドウで使える機能](../in-the-window.md)と[権限の指定](../permissions.md)を参照してください。
