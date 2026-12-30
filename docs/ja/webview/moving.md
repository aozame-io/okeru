# Electron や Tauri からの移行

ページのコードは、そのまま使えます。変わるのは、ページの外側です。`@okeru/webview` には、メインプロセスも、自分でプログラムするウィンドウもありません。このページでは、移行できるかどうかの判断と、機能の置き換え方を説明します。Tauri は、`@okeru/webview` と同じように、OS の WebView でページを表示するツールです。

## 移行に向いているか

次のどれかに当てはまる場合は、Electron や Tauri を使い続けてください。

- Intel の Mac でも動かす必要がある
- どの OS でも同じ表示にする必要がある。Tauri と同じく、ページは OS の WebView で表示します。macOS と Linux では WebKit、Windows では Chromium です
- 独自のネイティブコードで、ウィンドウそのものを操作している
- アプリの大部分がメインプロセスにある、または Tauri の機能を多く使う Rust のコードで書かれている

そのほかの制限は[対応していない機能と制限](limits.md)に、サイズや時間の比較は [Tauri・Electron との比較](compare.md)にあります。

## ページから始める

1. ページだけを、`/` で配信する設定でフォルダーにビルドする
2. ブラウザで開く。Electron や Tauri がないと動かない部分が、置き換えの対象になる
3. `bunx @okeru/webview --id io.example.app` を実行し、アプリを開く
4. 次の表を見ながら、1 つずつ置き換える

## 機能の対応表

| 機能                         | Electron                       | Tauri                      | `@okeru/webview`                                                 |
| ---------------------------- | ------------------------------ | -------------------------- | ---------------------------------------------------------------- |
| アプリの設定                 | `main.js`、electron-builder    | `tauri.conf.json`          | [okeru.config.ts](api/config.md)                                 |
| ページに許可する機能         | `preload`、`contextBridge`     | capabilities               | [`allow`](permissions.md)                                        |
| ページの外で動く独自のコード | `ipcMain`、`ipcRenderer`       | コマンド、`invoke()`       | [Rust の関数](rust.md)、またはほかの言語の[ヘルパー](helper.md)  |
| ファイルを選ぶダイアログ     | `dialog`                       | dialog プラグイン          | [`showOpenFilePicker()`](files.md) など、Web 標準の関数          |
| パスを指定したファイル操作   | `fs`                           | file system プラグイン     | [パスを指定したファイル操作](disk.md)                            |
| プログラムの実行             | `child_process`                | shell プラグイン           | [コマンドの実行](commands.md)                                    |
| CORS の制限を受けない通信    | `net`                          | HTTP プラグイン            | [`appFetch()`](fetch.md)                                         |
| メニュー                     | `Menu`                         | `Menu`                     | [`setMenu()`](menus.md)                                          |
| トレイ                       | `Tray`                         | `TrayIcon`                 | [`setTray()`](tray.md)                                           |
| 通知                         | `Notification`                 | notification プラグイン    | [`notify()`](notifications.md)                                   |
| グローバルショートカット     | `globalShortcut`               | global shortcut プラグイン | [`setShortcuts()`](shortcuts.md)                                 |
| 複数のウィンドウ             | `BrowserWindow`                | `WebviewWindow`            | [`openWindow()`](tabs.md)、または `window.open()`                |
| リンクからアプリを開く       | `setAsDefaultProtocolClient()` | deep link プラグイン       | マニフェストの [`protocol_handlers`](links.md)                   |
| ウィンドウを 1 つにする      | `requestSingleInstanceLock()`  | single instance プラグイン | マニフェストの [`launch_handler`](links.md#同じウィンドウで開く) |
| ログイン時の自動起動         | `setLoginItemSettings()`       | autostart プラグイン       | [`setOpensAtLogin()`](login.md)                                  |
| パスワードやトークンの保存   | `safeStorage`                  | stronghold プラグイン      | [`setSecret()`](secrets.md)                                      |
| アプリの設定値の保存         | electron-store                 | store プラグイン           | [`localStorage`](storage.md)                                     |
| スリープの防止               | `powerSaveBlocker`             |                            | [`preventSleep()`](awake.md)                                     |
| ブラウザでページを開く       | `shell.openExternal()`         | opener プラグイン          | Web と同じ、普通のリンク                                         |
| 自動更新                     | electron-updater               | updater プラグイン         | [自動更新](updates.md)                                           |
| ウィンドウの位置の記憶       | electron-window-state          | window state プラグイン    | 設定は不要。閉じたときの位置で開く                               |

SQLite のようなデータベースはありません。IndexedDB を使うか、[Rust の関数](rust.md)からデータベースを読み書きしてください。

## 通信先を指定する

最初の状態では、ページはどこにも接続できません。ページが通信するサーバーと、ファイルを読み込むほかのサイトを、すべて [`connect`](connect.md) に指定してください。移行でいちばん忘れやすい設定です。

## すでに使っているユーザーへの対応

- **保存したデータは、自動では引き継がれません。** ページのオリジンが変わるため、以前の `localStorage` や IndexedDB は読み込めません。古いアプリの最後のバージョンに[バックアップをファイルに保存する機能](storage.md#バックアップを保存できるようにする)を付け、新しいアプリで読み込めるようにしてください
- **古いアプリが、自動更新で新しいアプリになることはありません。** okeru が更新できるのは、okeru で作成したアプリだけです。古いアプリの中で、新しいアプリの入手先を案内してください
- 新しいアプリは、古いアプリとは別にインストールされます。特に、同じリンクやファイルを開くアプリの場合は、古いアプリを削除するように案内してください
