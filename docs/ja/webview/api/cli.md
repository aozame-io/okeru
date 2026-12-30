# コマンドライン

```text
okeru-webview [folder] [--id <id>] [options]
okeru-webview dev [folder] [--id <id>] [--allow <what>] [--connect <address>] [--site <address>] [--service <type>]
okeru-webview helper [folder]
okeru-webview wasm
okeru-webview installer [app] [options]
okeru-webview signing [file ...] [options]
okeru-webview update-key [--id <id>]
```

`bunx @okeru/webview` で実行します（npm では `npx @okeru/webview`）。`package.json` の `scripts` の中では `okeru-webview` と書きます。

フォルダーと識別子を含むすべてのオプションは、[okeru.config.ts か okeru.config.toml](config.md) にも書けます。両方に指定したオプションは、コマンドラインの値が使われます。

## アプリを作成する

`[folder]` には、ビルドした Web アプリのフォルダー（`index.html` のある場所）を指定します。省略すると、`dist`、`build`、`out` など、ビルドの出力フォルダーを自動で検出します。表の丸括弧の中の値は、省略時の値です。

| オプション                            | 説明                                                                                                                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--id <id>`                           | ほかのアプリと重複しない識別子。例: `io.example.app`。コマンドラインか設定ファイルのどちらかに必ず指定する。配布後は変更しない                                                                         |
| `--icon <file>`                       | [アイコン](../install.md#ビルドの条件)の元の画像（省略時はマニフェストのアイコン。なければ `public/icon.png`）                                                                                         |
| `--out <folder>`                      | 出力先のフォルダー（`native`）。関係のないファイルがあるフォルダーを指定すると、何も変更せずにエラーになる                                                                                             |
| `--app-version <version>`             | OS に表示されるバージョン（`package.json` のバージョン）                                                                                                                                               |
| `--allow <what>`                      | アプリで使う機能の[権限](../permissions.md)。複数ある場合は繰り返し指定する                                                                                                                            |
| `--connect <address>`                 | [ページの接続先](../connect.md)。例: `https://api.example.com`。複数ある場合は繰り返し指定する                                                                                                         |
| `--site <address>`                    | [アプリのウィンドウで開く](../connect.md#ほかのサイトをアプリのウィンドウで開く)ほかのサイト。例: `https://help.example.com`。複数ある場合は繰り返し指定する                                           |
| `--read <folder>`、`--write <folder>` | `--allow files` のアプリで、[ユーザーが選択しなくても使えるフォルダー](../disk.md#アクセスできる範囲)。複数ある場合は繰り返し指定する。どちらかを指定すると、設定ファイルの `files` はすべて無視される |
| `--service <type>`                    | `--allow network` と一緒に指定する、アプリで探す[機器](../devices.md)の種類。例: `_ipp._tcp`。複数ある場合は繰り返し指定する                                                                           |
| `--command <name>`                    | [ターミナルからアプリを開く](../command.md)ためのコマンド名。例: `notes`                                                                                                                               |
| `--helper <path>`                     | [Rust で書いた関数](../rust.md)のフォルダー、またはビルド済みの[独自のプログラム](../helper.md)のパス                                                                                                  |
| `--click-through`                     | macOS で、[後ろにあるウィンドウの最初のクリック](../tabs.md#macos-の後ろにあるウィンドウ)をページにも送る                                                                                              |
| `--error-log`                         | アプリで起きたエラーやクラッシュを、ユーザーのパソコンの[ログ](../error-log.md)に記録する                                                                                                              |
| `--update <address>`                  | [自動更新](../updates.md)のファイルを公開する場所の URL。`--public-key <key>` に、`update-key` で表示された公開鍵も指定する                                                                            |
| `--may-run <line>`                    | `any-command` の代わりに、ページから[実行できるコマンド](../commands.md#実行できるコマンドの限定)を指定する。複数ある場合は繰り返し指定する                                                            |

## 開発中のページを表示する

`dev` は、`[folder]`（`.`）の Vite を起動し、そのページをアプリのウィンドウに表示します。`--id`、`--allow`、`--connect`、`--site`、`--service`、`--helper` は上の表と同じです。詳しくは[開発中にウィンドウで確認する](../developing.md)を参照してください。

`helper [folder]` は、`[folder]`（省略すると、okeru.config.ts の `helper` に指定したフォルダー）にある [Rust の関数](../rust.md)をビルドし、ページで使う `@okeru/helper` を出力します。

`wasm` は、okeru.config.ts の `wasm` に指定したフォルダーにある[ページ用の Rust](../../pwa/rust.md) をビルドします。`dev` と Vite のプラグインは、どちらも自動で行います。

## インストーラーを作成する

`[app]` には、アプリのフォルダー（`native`）を指定します。

| オプション         | 説明                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `--out <folder>`   | 出力先のフォルダー（`release`）                                                                                          |
| `--maker <name>`   | アプリの作成者。例: `"Example <hello@example.com>"`（省略時はアプリ名）                                                  |
| `--choices`        | [インストール方法をユーザーが選べる](../installer.md#インストール方法をユーザーが選べるようにする)ようにする             |
| `--license <file>` | 使用許諾のテキストファイル                                                                                               |
| `--welcome <file>` | 最初に表示する文章のテキストファイル                                                                                     |
| `--picture <file>` | 表示する PNG 画像（[サイズ](../installer.md#表示をカスタマイズする)）                                                    |
| `--sign`           | アプリとインストーラーに[署名](../signing.md)する。`--no-sign` を付けると、設定ファイルの `sign` を無視する              |
| `--store`          | 代わりに [Microsoft Store](../store.md) 用のパッケージ（`.msix`）を作成する。Windows だけ                                |
| `--try`            | `--store` と一緒に指定する。Store からインストールした状態のアプリを、[このパソコンで試す](../store.md#提出する前に試す) |

## 署名の準備をする

[署名](../signing.md)に必要なものがそろっているかを確認し、次の手順を表示します。macOS では、Apple から受け取った `.cer` と `.p8` を `[file ...]` に指定すると、キーチェーンに登録します。

| オプション              | 説明                                                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `--issuer <id>`         | App Store Connect に表示される Issuer ID。`.p8` を指定するときに必要                                                               |
| `--github <owner/name>` | `--sign` に必要な情報を、`gh` を使ってリポジトリの Secrets に登録する（[GitHub Actions](../signing.md#github-actions-で署名する)） |

## 更新用の鍵を作成する

`okeru-webview update-key` は、[自動更新](../updates.md)に使う鍵を作成し、設定ファイルに書く内容を表示します。設定ファイルに `id` がない場合は、`--id` を指定してください。鍵がすでにある場合は、作り直さずに同じ内容を表示します。

`--help` はこの一覧を、`--version` はバージョンを表示します。エラーがあると、終了コード 1 を返します。
