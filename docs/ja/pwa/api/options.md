# ビルドのオプション

[okeru.config.ts](config.md)、Vite のプラグイン、Nuxt のモジュール、SvelteKit のアダプターのラッパー、`finish()` に指定できるオプションです。ほとんどは[コマンドライン](cli.md)でも指定できます。

## オプション一覧

すべて省略できます。SvelteKit では、`@okeru/pwa/sveltekit` の `okeru()` の第 2 引数に指定します。Nuxt では `modules: [['@okeru/pwa/nuxt', { offline: 'page.html' }]]` のように書きます。

| オプション    | コマンドライン                     | 説明                                                                                                                      |
| ------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `icon`        | `--icon`                           | [各サイズのアイコン](../name-and-icon.md#アイコン)の元になる画像                                                          |
| `manifest`    |                                    | マニフェストの内容。ファイルの代わりに指定する                                                                            |
| `splash`      | `--splash`                         | iPhone と iPad でアプリの起動中に表示するスプラッシュ画面を生成する                                                       |
| `offline`     | `--offline`                        | [キャッシュされていない URL](../offline.md) で表示するページ                                                              |
| `pages`       | `--pages '/boards/*=index.html'`   | [対応するファイルのない URL](../offline.md#url-ごとに表示するページを指定する) で、サーバーに問い合わせずに表示するページ |
| `ignore`      | `--ignore '/api/*'`                | [サービスワーカーの対象から外す](../offline.md#サービスワーカーの対象から外す) URL                                        |
| `needs`       | `--needs '/*.wasm'`                | 初回アクセス時からキャッシュする[大きなファイル](../big-files.md)                                                         |
| `keep`        | `--keep '/api/*=network-first'`    | キャッシュする [API レスポンス](../api-answers.md)                                                                        |
| `visited`     | `--visited`、`--visited-signed-in` | 一度表示したらキャッシュする[サーバーがレンダリングするページ](../server-pages.md)                                        |
| `resend`      | `--resend`                         | 送信先の URL。オフラインのときのリクエストを保存し、[あとで送信する](../sending.md)                                       |
| `addToWorker` | `--add-to-worker`                  | サービスワーカーに追加する[独自のスクリプト](../worker-code.md)                                                           |
| `leaveOut`    |                                    | キャッシュしないファイルを判定する関数。例: `(path) => path.endsWith('.pdf')`                                             |
| `also`        | `--also _next/static=.next/static` | ビルドの出力フォルダーと一緒に配信する別のフォルダー                                                                      |
| `base`        | `--base`                           | フォルダーを配信する URL のパス。Vite、Nuxt、SvelteKit では自動で設定される                                               |
| `root`        |                                    | アプリのフォルダー。`icon` のパスの基準になる                                                                             |
| `worker`      | `--worker`                         | サービスワーカーのファイル名（`sw.js`）                                                                                   |

`keep` には、`'network-first'` などの文字列だけでなく、次の項目を持つオブジェクトも指定できます。

| `keep` の項目 | 省略時の値 | 説明                                                                                                               |
| ------------- | ---------- | ------------------------------------------------------------------------------------------------------------------ |
| `how`         |            | `'network-first'`、`'stale-while-revalidate'`、`'cache-first'` のいずれか                                          |
| `days`        | 30         | キャッシュを保存する日数の上限                                                                                     |
| `entries`     | 100        | キャッシュを保存する件数の上限                                                                                     |
| `seconds`     | 5          | キャッシュがあるとき、`network-first` で低速な回線からのレスポンスを待つ秒数                                       |
| `orElse`      |            | オフラインでキャッシュもないときに返す、ビルドの出力に含まれるファイル                                             |
| `signedIn`    | `false`    | [特定のユーザー専用のレスポンス](../signing-in.md)もキャッシュする。ログアウト時に `forget()` を呼び出す必要がある |

## ほかのライブラリの用語との対応

| Workbox・vite-plugin-pwa                | okeru                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| プリキャッシュ、`globPatterns`          | 指定は不要。ビルドしたファイルを自動でキャッシュする。5 MB を超えるファイルは `needs` に指定する |
| `globIgnores`                           | `leaveOut`                                                                                       |
| ランタイムキャッシュ、`runtimeCaching`  | API のレスポンスは `keep`、ページは `visited`                                                    |
| `networkTimeoutSeconds`                 | `keep` の `seconds`                                                                              |
| `maxEntries`、`maxAgeSeconds`           | `keep` の `entries` と `days`                                                                    |
| `navigateFallback`                      | `pages` と `offline`                                                                             |
| `navigateFallbackDenylist`              | `ignore`                                                                                         |
| Background Sync（バックグラウンド同期） | `resend`                                                                                         |
| `importScripts`                         | `addToWorker`                                                                                    |

これらのライブラリをすでに使っているアプリでは、[ほかのライブラリからの移行](../moving.md)を参照してください。

## コマンドラインで指定できない設定

`manifest`、`leaveOut`、`keep` の `days` などは、コマンドラインでは指定できません。これらを使う場合は、[okeru.config.ts](config.md) に書いてください。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  pwa: { keep: { '/api/*': { how: 'network-first', days: 7 } } },
});
```

ビルドの中でほかの処理も行う場合は、`okeru` コマンドの代わりに、次のようなスクリプトを実行できます。

```js
// finish.mjs
import { finish } from '@okeru/pwa/finish';

const { warnings } = await finish('dist', {
  keep: { '/api/*': { how: 'network-first', days: 7 } },
});
for (const warning of warnings) console.warn(warning);
```

```json
{ "scripts": { "build": "astro build && bun finish.mjs" } }
```

スクリプトでは、フォルダーは自動で検出されません。Next.js のサーバーでは、`finish('public', { also: { '_next/static': '.next/static' } })` のように指定します。
