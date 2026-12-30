# okeru.config.ts

アプリの設定は、ファイルにまとめて書けます。ファイルは、アプリのフォルダーの `package.json` と同じ場所に置きます。設定ファイルがあれば、コマンドにオプションを付ける必要はありません。設定ファイルは必須ではなく、すべて[コマンドライン](cli.md)でも指定できます。

<SettingsFilm />

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    id: 'io.example.app',
    allow: { camera: 'To show you to the others', notifications: true },
    installer: { maker: 'Example <hello@example.com>', choices: true },
  },
});
```

```json
{
  "scripts": {
    "app": "vite build && okeru-webview",
    "installer": "okeru-webview installer"
  }
}
```

`webview` のほかに `wasm` があり、[ページで使う Rust](../../pwa/rust.md) のフォルダーを指定します。例: `wasm: ['search']`。TOML では、最初の `[…]` より上に書きます。

## `webview`

| オプション     | 省略時の値                                                   | 説明                                                                                                                                                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page`         | ビルドの出力フォルダー（`dist` など。自動で検出）            | ビルドした Web アプリのフォルダー                                                                                                                                                                                                                                                                                         |
| `outdir`       | `native`                                                     | アプリの出力先のフォルダー                                                                                                                                                                                                                                                                                                |
| `id`           | `--id` の値                                                  | ほかのアプリと重複しない識別子。配布後は変更しない                                                                                                                                                                                                                                                                        |
| `icon`         | マニフェストのアイコン。なければ `public` の `icon.svg` など | [アイコン](../install.md#ビルドの条件)の元の画像。[使える形式](../../pwa/name-and-icon.md#アイコン)は `@okeru/pwa` と同じ                                                                                                                                                                                                 |
| `manifest`     | フォルダーにあるマニフェスト                                 | [Web アプリマニフェスト](../install.md#ビルドの条件)。例: `{ name: 'Notes' }`。指定すると、フォルダーのマニフェストの代わりに使われる                                                                                                                                                                                     |
| `root`         | 設定ファイルのフォルダー                                     | アプリのフォルダー（`package.json` のある場所）                                                                                                                                                                                                                                                                           |
| `version`      | `package.json` のバージョン                                  | OS に表示されるバージョン                                                                                                                                                                                                                                                                                                 |
| `allow`        | `{}`                                                         | アプリで使う機能の[権限](../permissions.md)と、macOS で表示する文                                                                                                                                                                                                                                                         |
| `files`        |                                                              | `allow` に `files` を指定したアプリで、[ユーザーが選択しなくても使えるフォルダー](../disk.md#アクセスできる範囲)。`{ read, write }`                                                                                                                                                                                       |
| `connect`      | `[]`                                                         | [ページの接続先](../connect.md)。例: `https://api.example.com`                                                                                                                                                                                                                                                            |
| `sites`        | `[]`                                                         | [アプリのウィンドウで開く](../connect.md#ほかのサイトをアプリのウィンドウで開く)ほかのサイト。例: `https://help.example.com`                                                                                                                                                                                              |
| `fileMenu`     | `[]`                                                         | [ファイルの右クリックメニュー](../files.md#ファイルの右クリックメニュー)の項目。`name`、`url`、`files` を書く                                                                                                                                                                                                             |
| `services`     | `[]`                                                         | アプリで探す、[ネットワークの機器](../devices.md)の種類。`allow` の `network` も必要                                                                                                                                                                                                                                      |
| `command`      | なし                                                         | [ターミナルからアプリを開く](../command.md)ためのコマンド名。例: `notes`                                                                                                                                                                                                                                                  |
| `helper`       |                                                              | [Rust で書いた関数](../rust.md)のフォルダー、またはビルド済みの[独自のプログラム](../helper.md)のパス                                                                                                                                                                                                                     |
| `clickThrough` | `false`                                                      | macOS で、[後ろにあるウィンドウの最初のクリック](../tabs.md#macos-の後ろにあるウィンドウ)をページにも送る                                                                                                                                                                                                                 |
| `errorLog`     | `false`                                                      | アプリで起きたエラーやクラッシュを、ユーザーのパソコンの[ログ](../error-log.md)に記録する                                                                                                                                                                                                                                 |
| `texts`        |                                                              | [Windows のインストーラーの文章](../languages.md#インストーラーの文章)を変える、またはほかの言語を追加する。`{ installer: { … } }`                                                                                                                                                                                        |
| `update`       |                                                              | `{ from, publicKey }`。[自動更新](../updates.md)のファイルを公開する場所の URL と、公開鍵                                                                                                                                                                                                                                 |
| `mayRun`       | なし                                                         | `any-command` を指定せずに、ページから[実行できるコマンド](../commands.md#実行できるコマンドの限定)。例: `[['ffprobe', '<file>']]`                                                                                                                                                                                        |
| `installer`    |                                                              | `okeru-webview installer` の設定。`outdir`（`release`）、`maker`、`choices`、`license`、`welcome`、`picture`、[`sign`](../signing.md#証明書が複数ある場合)。内容は [`makeInstaller()`](pack.md#makeinstalleroptions) と同じ。`store` は [Microsoft Store でのアプリの情報](../store.md)で、`--store` を付けたときだけ使う |

同じファイルの `pwa` には、[`@okeru/pwa`](../../pwa/api/config.md) の設定を書けます。`icon`、`manifest`、`root` の意味は `pwa` と同じです。両方のパッケージを使うアプリでは、`pwa` にだけ書いてください。`@okeru/pwa` がマニフェストとアイコンをビルドの出力フォルダーに書き込み、`@okeru/webview` がそれを使います。片方のパッケージしかインストールしていなくても、エディターの補完は `pwa` と `webview` の両方で効きます。

## TOML で書く

同じ設定を `okeru.config.toml` にも書けます。使えるオプションと設定のチェックの内容は、`okeru.config.ts` と同じです。

```toml
#:schema ./node_modules/@okeru/webview/dist/config.schema.json

[webview]
page = "dist"
id = "io.example.app"

[webview.allow]
camera = "To show you to the others"
notifications = true

[webview.installer]
maker = "Example <hello@example.com>"
choices = true
```

1 行目を書いておくと、エディターでオプションの補完と説明が表示され、誤りも入力中にわかります（[必要な準備](../../pwa/api/config.md#toml-で書く)）。

## Vite で使う

プラグインを追加すると、`vite build` のたびに、最後にアプリが作成されます。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';
import { webview } from '@okeru/webview/vite';

export default { plugins: [okeru(), webview({ id: 'io.example.app' })] };
```

`webview()` には、表のオプションのうち `installer` 以外を指定できます。設定ファイルも読み込みます。`okeru()` と一緒に使う場合は、`okeru()` のあとに書いてください。インストーラーは、別のコマンドで作成します。

次のように書くと、`vite build --mode app` を実行したときだけアプリを作成します。

```ts
// vite.config.ts
import { webview } from '@okeru/webview/vite';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  plugins: [mode === 'app' && webview({ id: 'io.example.app' })],
}));
```

Vite の `base` が `/` と `./` 以外の場合は、エラーになります。サブパスで公開するアプリでは、上のように `vite build --mode app` のときだけプラグインを使い、`base` を `/` にしてください。

このプラグインは、Vite だけでビルドするアプリ用です。SvelteKit や Astro などでは、ビルドのあとに `okeru-webview` を実行してください。

## 設定ファイルが読み込まれる場所

コマンドは実行したフォルダー、プラグインは `vite.config.ts` のフォルダーにある設定ファイルを読み込みます。ほかのフォルダーは探しません。モノレポでは、アプリごとのフォルダーに設定ファイルを置き、そのフォルダーでコマンドを実行してください。`pack()` と `makeInstaller()` は、設定ファイルを読み込みません。

同じオプションをコマンドやプラグインにも指定した場合は、コマンドやプラグインの値が優先されます。たとえば、コマンドラインで `--allow` を指定すると、設定ファイルの `allow` はすべて無視されます。設定ファイルに書いたパスは、設定ファイルのあるフォルダーが基準になります。

ファイル名は `okeru.config.ts` のほか、拡張子が `.mts`、`.js`、`.mjs`、`.toml` のものも使えます。複数あるとエラーになります。`.ts` と `.mts` は、Node 22.18 以降または Bun で読み込めます（[詳細](../../pwa/api/config.md#ファイル名)）。
