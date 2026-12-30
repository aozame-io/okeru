# okeru.config.ts

アプリの設定は、1 つのファイルにまとめて書けます。ファイルは、アプリのフォルダーの `package.json` と同じ場所に置きます。必須ではなく、ファイルがなくても okeru は動作します。

<SettingsFilm />

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  pwa: {
    keep: { '/api/*': { how: 'network-first', days: 7 } },
  },
  webview: {
    page: 'dist',
    id: 'io.example.app',
  },
});
```

`pwa` には、[ビルドのオプション](options.md)を指定します。`webview` は [`@okeru/webview`](../../webview/api/config.md) の設定で、使わない場合は省略します。[`@okeru/mobile`](../../mobile/api/index.md) の設定は `mobile` に書きます。どれか 1 つのパッケージしかインストールしていなくても、エディターの補完はすべての設定で効きます。

このほかに `wasm` があり、[ページで使う Rust](../rust.md) のフォルダーを指定します。`@okeru/pwa` と `@okeru/webview` で共通の設定です。例: `wasm: ['search']`

## 設定ファイルが読み込まれる場所

| 使うもの                                     | 設定ファイルを探すフォルダー  |
| -------------------------------------------- | ----------------------------- |
| `okeru` コマンド（`okeru doctor` も同じ）    | コマンドを実行したフォルダー  |
| Vite のプラグイン                            | `vite.config.ts` のフォルダー |
| Nuxt のモジュール                            | アプリのフォルダー            |
| SvelteKit のアダプターをラップする `okeru()` | ビルドを実行したフォルダー    |

プラグイン、モジュール、SvelteKit の `okeru()` に `root`（アプリのフォルダー）を指定した場合は、そのフォルダーを探します。`finish()` は設定ファイルを読み込まず、引数で渡したオプションだけを使います。

ほかのフォルダーは探しません。モノレポでは、アプリごとのフォルダーに設定ファイルを置き、そのフォルダーでコマンドを実行してください。

## 優先順位

同じオプションをコマンドやプラグインにも指定した場合は、コマンドやプラグインの値が優先されます。2 つの値は統合されません。たとえば、コマンドラインで `--keep` を指定すると、設定ファイルの `keep` はすべて無視されます。

設定ファイルに書いたパスは、設定ファイルのあるフォルダーが基準になります。`root` を指定した場合、`icon` だけは `root` が基準になります。

## TOML で書く

同じ設定を `okeru.config.toml` にも書けます。TypeScript より TOML に慣れている場合や、TypeScript を使わないプロジェクトに向いています。`leaveOut` を除き、使えるオプションと設定のチェックの内容は、`okeru.config.ts` と同じです。

```toml
#:schema ./node_modules/@okeru/pwa/dist/config.schema.json

[pwa.keep]
"/api/*" = { how = "network-first", days = 7 }

[webview]
page = "dist"
id = "io.example.app"
```

1 行目を書いておくと、エディターでオプションの補完と説明が表示され、長すぎる文字列や大きすぎる数値などの誤りも、入力中にわかります。VS Code では、[Even Better TOML](https://marketplace.visualstudio.com/items?itemName=tamasfe.even-better-toml) などの TOML の拡張機能が必要です。1 行目のパスは、設定ファイルのあるフォルダーが基準です。モノレポでは、`../../node_modules` で始まる場合があります。1 行目がなくても設定は読み込まれますが、エディターの補完は表示されません。

`leaveOut` は関数なので、TOML では書けません。使う場合は、`okeru.config.toml` の代わりに `okeru.config.ts` を使ってください。

## ファイル名

`okeru.config.ts`、`okeru.config.mts`、`okeru.config.js`、`okeru.config.mjs`、`okeru.config.toml` のいずれかです。複数あるとエラーになります。

`.ts` と `.mts` は、Node 22.18 以降または Bun で読み込めます。それより古い Node では、`okeru.config.mjs` か `okeru.config.toml` を使ってください。Node は型を取り除くだけなので、`enum` などの構文は使えません。

## エラー

設定に誤りがあると、ビルドを中止し、誤りの場所を表示します。

```text
okeru: okeru.config.ts, in `pwa`: `keep['/api/*'].days`: it has to be a number, and is a string
```

存在しないオプションを書いた場合は、警告だけを表示します。`webview` に誤りがあっても `okeru` は動作し、`pwa` に誤りがあっても `okeru-webview` は動作します。
