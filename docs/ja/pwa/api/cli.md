# コマンドライン

```text
okeru [folder] [options]
okeru clean [folder]
okeru doctor [folder or address]
okeru wasm
okeru push-key
okeru push <title> [--open <page>]
```

`bunx okeru` で実行します（npm では `npx okeru`）。`package.json` の `scripts` の中では、`okeru` とだけ書いて実行できます。`bunx okeru` を使うには、プロジェクトに `@okeru/pwa` がインストールされている必要があります。

| コマンド                           | 説明                                                                                                                                                                                                                          |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `okeru [folder]`                   | ビルドの出力を PWA にする。フォルダーを省略すると、ビルドの出力フォルダーを自動で検出する                                                                                                                                     |
| `okeru clean [folder]`             | 開発用の `sw.js` を `static` または `public` に出力する。以前のビルドを片づけ、[通知](../notifications.md)を試せるようにする。`dist` などのフォルダーを指定すると、ユーザーのブラウザから okeru を取り除く `sw.js` を出力する |
| `okeru doctor [folder or address]` | 問題を検出し、直し方を表示する。ファイルは変更しない（[okeru doctor で診断する](../doctor.md)）                                                                                                                               |
| `okeru wasm`                       | [ページで使う Rust](../rust.md) をビルドし、ページからインポートするモジュールを出力する。Vite のプラグインを使う場合は不要                                                                                                   |
| `okeru push-key`                   | サーバーから[通知](../notifications.md)を送るための鍵を作り、`.env.local` に書き込む                                                                                                                                          |
| `okeru push <title>`               | [Vite の開発サーバー](../notifications.md#サーバーから送信する-vite-で試す)で通知を許可したブラウザに、通知を送る。`--open <page>` で、押したときに開くページを指定できる                                                     |

## オプション

丸括弧の中の値は、省略時の値です。

| オプション                   | 説明                                                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `--offline <page>`           | [キャッシュされていない URL](../offline.md) で表示するページ。[URL ごと](../offline.md#コマンドラインで指定する)にも指定できる |
| `--pages <address=page>`     | [対応するファイルのない URL](../offline.md#url-ごとに表示するページを指定する) で表示するページ。例: `'/boards/*=index.html'`  |
| `--ignore <address>`         | [サービスワーカーの対象から外す](../offline.md#サービスワーカーの対象から外す) URL。例: `'/api/*'`                             |
| `--needs <files>`            | 初回アクセス時からキャッシュする[大きなファイル](../big-files.md)。例: `'/*.wasm'`                                             |
| `--icon <picture>`           | [各サイズのアイコン](../name-and-icon.md#アイコン)の元になる画像（`public/icon.png`）                                          |
| `--splash`                   | iPhone と iPad でアプリの起動中に表示するスプラッシュ画面を生成する                                                            |
| `--base <address>`           | フォルダーを配信する URL のパス（`/`）                                                                                         |
| `--worker <file>`            | サービスワーカーのファイル名（`sw.js`）                                                                                        |
| `--also <address=folder>`    | ビルドの出力フォルダーと一緒に配信する別のフォルダー。例: `_next/static=.next/static`                                          |
| `--visited <page>`           | 一度表示したら、オフラインでも開けるようにする[サーバーがレンダリングするページ](../server-pages.md)                           |
| `--visited-signed-in <page>` | `--visited` と同じ。[特定のユーザー専用のページ](../signing-in.md)が対象                                                       |
| `--keep <address=how>`       | キャッシュする [API レスポンス](../api-answers.md)。例: `'/api/*=network-first'`                                               |
| `--resend <address>`         | 送信先の URL。オフラインのときのリクエストを保存し、[オンラインに戻ってから送信する](../sending.md)                            |
| `--add-to-worker <file>`     | サービスワーカーに追加する[独自のスクリプト](../worker-code.md)                                                                |
| `--help`、`--version`        | この一覧、またはバージョンを表示する                                                                                           |

`--offline`、`--pages`、`--ignore`、`--needs`、`--also`、`--visited`、`--visited-signed-in`、`--keep`、`--resend` は、複数回指定できます。`okeru doctor` に指定できるのは `--also` と `--worker` だけです。

毎回同じオプションを指定する場合は、[okeru.config.ts か okeru.config.toml](config.md) にも書けます。両方に指定したオプションは、コマンドラインの値が使われます。

`*` を含む値は引用符で囲んでください。囲まないと、シェルがファイル名に展開します。

## フォルダーの自動検出

Next.js のビルドの出力があれば、それを使います。なければ `dist/client`、`build/client`、`.output/public`、`dist`、`build`、`out` を探します。後ろの 3 つは、中に `index.html` がある場合だけ対象になります。複数見つかった場合は処理を中止し、フォルダーを指定するよう求めます。

## 終了コード

正常に終了すると 0、エラーがあると 1 を返します。警告は終了コードに影響しません。
