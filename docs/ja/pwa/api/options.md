# ビルドの設定

Vite のプラグイン、Nuxt のモジュール、SvelteKit のアダプターの外側、`finish()` に書けるものです。ほとんどは[コマンド](cli.md)でも書けます。

## すべての設定

どれも書かなくて動きます。`@okeru/pwa/vite` の `okeru()`、`@okeru/pwa/sveltekit`（アダプターの次に渡す）、`finish()`、Nuxt で同じものが使えます。Nuxt では `modules: [['@okeru/pwa/nuxt', { offline: 'page.html' }]]` と書きます。

| 設定          | コマンド                           | 働き                                                                                               |
| ------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------- |
| `icon`        | `--icon`                           | [アイコン](../name-and-icon.md#アイコン)の元になる画像                                             |
| `manifest`    |                                    | ファイルの代わりに書く manifest                                                                    |
| `splash`      | `--splash`                         | iPhone がアプリを開く間に出す画面                                                                  |
| `offline`     | `--offline`                        | [残していないアドレス](../offline.md)で出すページ                                                  |
| `pages`       | `--pages '/boards/*=index.html'`   | [ファイルの無いアドレス](../offline.md#アドレスごとにページを選ぶ)で、サーバーに聞かずに出すページ |
| `ignore`      | `--ignore '/api/*'`                | サービスワーカーが[触らないアドレス](../offline.md#サービスワーカーが触らないアドレス)             |
| `needs`       | `--needs '/*.wasm'`                | 最初から残す、[アプリに欠かせない大きいファイル](../big-files.md)                                  |
| `keep`        | `--keep '/api/*=network-first'`    | 残しておく[返事](../api-answers.md)                                                                |
| `visited`     | `--visited`, `--visited-signed-in` | 一度見たら残す[サーバーのページ](../server-pages.md)                                               |
| `resend`      | `--resend`                         | [あとで送る](../sending.md)送り先                                                                  |
| `addToWorker` | `--add-to-worker`                  | [自分のスクリプト](../worker-code.md)                                                              |
| `leaveOut`    |                                    | 残さないファイルを決める関数: `(path) => path.endsWith('.pdf')`                                    |
| `also`        | `--also _next/static=.next/static` | 一緒に配られる、ほかのフォルダ                                                                     |
| `base`        | `--base`                           | フォルダが配られるアドレス。Vite・Nuxt・SvelteKit では自動                                         |
| `worker`      | `--worker`                         | サービスワーカーの名前（`sw.js`）                                                                  |

`keep` には、言葉 1 つの代わりに細かく書けます。

| `keep` の中 | 書かないとき | 働き                                                                         |
| ----------- | ------------ | ---------------------------------------------------------------------------- |
| `how`       |              | `'network-first'`・`'stale-while-revalidate'`・`'cache-first'` のどれか      |
| `days`      | 30           | 何日まで残すか                                                               |
| `entries`   | 100          | いくつまで残すか                                                             |
| `seconds`   | 5            | `network-first` で、残したものがあるときに何秒待つか                         |
| `orElse`    |              | つながらず、残したものも無いときに渡す、ビルドの中のファイル                 |
| `signedIn`  | `false`      | [本人だけのもの](../signing-in.md)も残す。ログアウトで `forget()` を呼ぶこと |

## コマンドで書けない設定

`okeru` をコマンドで動かしているなら、代わりにスクリプトを使えます。

```js
// finish.mjs
import { finish } from '@okeru/pwa/finish';

const { warnings } = await finish('dist', {
  keep: { '/api/*': { how: 'network-first', days: 7 } },
});
for (const warning of warnings) console.warn(warning);
```

```json
{ "scripts": { "build": "astro build && node finish.mjs" } }
```

スクリプトは、フォルダを自分では探しません。Next.js のサーバーでは `finish('public', { also: { '_next/static': '.next/static' } })` と書きます。
