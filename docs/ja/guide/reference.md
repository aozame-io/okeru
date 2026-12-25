# 設定と関数の一覧

## ビルドの設定

どれも書かなくて動きます。`@okeru/okeru/vite` の `okeru()`、`@okeru/okeru/sveltekit`（アダプターの次に渡す）、`finish()`、Nuxt で同じものが使えます。Nuxt では `modules: [['@okeru/okeru/nuxt', { offline: 'page.html' }]]` と書きます。

| 設定          | コマンド                           | 働き                                                                                          |
| ------------- | ---------------------------------- | --------------------------------------------------------------------------------------------- |
| `icon`        | `--icon`                           | [アイコン](installing.md#アイコン)の元になる画像                                              |
| `manifest`    |                                    | ファイルの代わりに書く manifest                                                               |
| `splash`      | `--splash`                         | iPhone がアプリを開く間に出す画面                                                             |
| `offline`     | `--offline`                        | [残していないアドレス](offline.md)で出すページ                                                |
| `needs`       | `--needs '/*.wasm'`                | 最初から残す、[アプリに欠かせない大きいファイル](offline.md#アプリに欠かせない大きいファイル) |
| `keep`        | `--keep '/api/*=network-first'`    | 残しておく[返事](offline.md#api-の返事)                                                       |
| `visited`     | `--visited`, `--visited-signed-in` | 一度見たら残す[サーバーのページ](offline.md#サーバーが描くページ)                             |
| `resend`      | `--resend`                         | [あとで送る](sending.md)送り先                                                                |
| `addToWorker` | `--add-to-worker`                  | [自分のスクリプト](#サービスワーカーに自分のコードを足す)                                     |
| `leaveOut`    |                                    | 残さないファイルを決める関数: `(path) => path.endsWith('.pdf')`                               |
| `also`        | `--also _next/static=.next/static` | 一緒に配られる、ほかのフォルダ                                                                |
| `base`        | `--base`                           | フォルダが配られるアドレス。Vite・Nuxt・SvelteKit では自動                                    |
| `worker`      | `--worker`                         | サービスワーカーの名前（`sw.js`）                                                             |

`keep` には、言葉 1 つの代わりに細かく書けます。

| `keep` の中 | 書かないとき | 働き                                                                      |
| ----------- | ------------ | ------------------------------------------------------------------------- |
| `how`       |              | `'network-first'`・`'stale-while-revalidate'`・`'cache-first'` のどれか   |
| `days`      | 30           | 何日まで残すか                                                            |
| `entries`   | 100          | いくつまで残すか                                                          |
| `seconds`   | 5            | `network-first` で、残したものがあるときに何秒待つか                      |
| `orElse`    |              | つながらず、残したものも無いときに渡す、ビルドの中のファイル              |
| `signedIn`  | `false`      | [本人だけのもの](signing-in.md)も残す。ログアウトで `forget()` を呼ぶこと |

## コマンドで書けない設定

`okeru` をコマンドで動かしているなら、代わりにスクリプトを使えます。

```js
// finish.mjs
import { finish } from '@okeru/okeru/finish';

const { warnings } = await finish('dist', {
  keep: { '/api/*': { how: 'network-first', days: 7 } },
});
for (const warning of warnings) console.warn(warning);
```

```json
{ "scripts": { "build": "astro build && node finish.mjs" } }
```

スクリプトは、フォルダを自分では探しません。Next.js のサーバーでは `finish('public', { also: { '_next/static': '.next/static' } })` と書きます。

## 画面で使うもの

どれも `@okeru/okeru` から読み込みます。サーバーがページを描いている間は、何もしません。

`startPwa({ every, worker })` は、サービスワーカーを動かします。何度呼んでも同じものが返ります。オプションの `worker` で名前を変えたときは、`startPwa({ worker: '/worker.js' })` のように、ここにも場所を書きます。公開したあとで名前を変えてはいけません。前に来た人には、古い名前のものが残り続けます。

| `startPwa()` の中     | 働き                                                                |
| --------------------- | ------------------------------------------------------------------- |
| `get()`               | `{ way, installed, ready, online, copied }`                         |
| `subscribe(listener)` | 今と、変わるたびに関数を呼ぶ。返ってくる関数で止まる                |
| `install()`           | [インストール](installing.md)するかを本人に聞く。したかどうかが返る |
| `update()`            | 読み直して[新しい版](updates.md)にする                              |
| `forget()`            | [その人について](signing-in.md)残したものを消す                     |

`online` はブラウザの `navigator.onLine` の値です。実際にはつながらないのに `true` のことがあります。

| 関数                   | 働き                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `outbox()`             | [送り待ち](sending.md#送り待ちを見せる): `get`・`subscribe`・`read`・`send`・`drop` |
| `onChanged(listener)`  | 残した返事が[変わった](offline.md#api-の返事)ことを知らせる                         |
| `onReceived(listener)` | [共有されたもの](sharing.md)と、開いたファイルを渡す                                |
| `canPush()`            | このブラウザで[通知](notifications.md)が使えるか                                    |
| `startPush(publicKey)` | 許可をもらい、サーバーに要るものを返す                                              |
| `stopPush()`           | 通知を止める                                                                        |
| `keepAwake()`          | 画面を点けたままにする                                                              |

## 画面を点けたままにする

タイマー、レシピ、楽譜などに使います。

```ts
import { keepAwake } from '@okeru/okeru';

const stop = keepAwake();
setTimeout(stop, 10 * 60_000);
```

画面が隠れると、ブラウザは点けておくのをやめます。`keepAwake()` は、返ってきた関数を呼ぶまで、画面に戻るたびに頼み直します。電池が少ないときはブラウザが断ることがあり、そのときは何も起きません。

## サービスワーカーに自分のコードを足す

`addToWorker: 'my-worker.js'` で、スクリプトをサービスワーカーに足せます。`import` を使わない、1 つのファイルの JavaScript です。先に動くので、ここで返事をした `fetch` は okeru に届きません。

```js
// my-worker.js
addEventListener('fetch', (event) => {
  if (new URL(event.request.url).pathname === '/hello.txt') {
    event.respondWith(new Response('hello'));
  }
});
```
