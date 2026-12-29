# ほかのライブラリから乗り換える

vite-plugin-pwa か next-pwa を使って、もう公開しているアプリのためのページです。前に開いたことのある人の端末には、古いサービスワーカーとキャッシュが残っています。このページは、主にその話です。

> [!CAUTION]
> 新しいサービスワーカーは、古いものと**同じアドレス**に置いてください。変えていなければ `/sw.js` です。違うアドレスに置くと、前に開いたことのある人には**古いアプリがずっと出続け**、エラーも出ません。名前か `scope` を変えていたなら、公開する前に[その説明](#名前か-scope-を変えていたとき)を読んでください。

## 使う人にどう見えるか

同じアドレスで古いアプリを置き換え、動かして確かめた結果です。

- **最初に開いたとき**、vite-plugin-pwa のように古いワーカーがページを残していると、もう 1 回だけ古いアプリが出ます。その間に新しいものが届き、次に読み込んだときから新しくなります。next-pwa はページを先にサーバーへ取りに行くので、すぐに新しくなります
- **開いたままの画面**では、新しいものが届いても、古いコードが動き続けます。`registerType: 'autoUpdate'` で `virtual:pwa-register` を使っていると、そのコードが画面を読み直し、入力の途中のものは消えます。そうでなければ画面はそのままですが、あとから読む部品は、読み直すまで見つからないことがあります
- **`registerType: 'prompt'`** でも、このときだけは、古いアプリの更新のお知らせが出ません
- **古いキャッシュ**は、[消す](#古いキャッシュを消す)まで端末に残ります

初めの 2 つは古いコードがすることなので、okeru からは変えられません。その次の版からは、開いている画面は[自分のファイルを使い続け、勝手に読み直されません](updates.md)。

どれも Chromium で確かめました。Firefox と WebKit（Safari のエンジン）では、最初に開いたときの動きが同じなこと、`virtual:pwa-register` を使わない画面が開いたまま残ること、下のコードで古いキャッシュが消えることを確かめました。ほかの点は、この 2 つでは試していません。Safari そのものと iPhone でも試していません。

## vite-plugin-pwa から

2.0.0 と比べています。

```sh
npm uninstall vite-plugin-pwa workbox-window
npm install -D @okeru/pwa
```

`vite.config.ts` の `VitePWA()` を `okeru()` に替えます。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default {
  plugins: [
    okeru({
      manifest: { name: 'Tea Timer', theme_color: '#00aa77' },
      keep: { '/api/articles/*': 'network-first' },
    }),
  ],
};
```

| `VitePWA()` では                        | okeru では                                                                                                                                             |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `manifest`                              | そのまま `manifest` に。`icons` を書かなければ、[1 枚の画像から作ります](install-button.md)                                                            |
| `filename`                              | 同じ名前を [`worker`](#名前か-scope-を変えていたとき) に                                                                                               |
| `registerType`・`injectRegister`        | 要りません。開いている画面を読み直すのは、[`reload`](updates.md#だれも読み直さない画面) でよいと答えたときだけです                                     |
| `workbox.globPatterns`                  | 要りません。画像や書体も含めて、ビルドで出たファイルを全部残します。外すものは `leaveOut` に                                                           |
| `workbox.maximumFileSizeToCacheInBytes` | [`needs`](big-files.md)                                                                                                                                |
| `workbox.navigateFallback`              | [`offline`](offline.md)。1 ページのアプリなら自動で見つかります。つながっているときも端末から出すなら [`pages`](offline.md#アドレスごとにページを選ぶ) |
| `workbox.navigateFallbackDenylist`      | [`ignore`](offline.md#サービスワーカーが触らないアドレス)                                                                                              |
| `workbox.runtimeCaching`                | [`keep`](api-answers.md)                                                                                                                               |
| `strategies: 'injectManifest'`          | okeru に無いことだけを [`addToWorker`](worker-code.md) に                                                                                              |
| `pwaAssets`                             | [`icon`](name-and-icon.md#アイコン)                                                                                                                    |

画面では、`registerSW()` と `useRegisterSW()` を `startPwa()` に替えます。`needRefresh` は `ready`、`updateServiceWorker()` は `update()` です。ボタンの書き方は[更新](updates.md)にあります。`tsconfig.json` の `vite-plugin-pwa/client` も消してください。

> [!IMPORTANT]
> 1 ページのアプリなら、`/settings` のようなアドレスをシークレットウィンドウで開いてみてください。vite-plugin-pwa は、公開先がそのアドレスを知らなくても端末から出します。okeru は、つながっている間はサーバーに聞くので、アプリのどのアドレスにも `index.html` を返すように、公開先を設定する必要があります。`pages: { '/*': 'index.html' }` と書けば今までどおり端末から出ますが、はじめて来た人のためには、やはり公開先の設定が要ります。

## next-pwa から

next-pwa 5.6.0 と @ducanh2912/next-pwa 10.2.9 と比べています。どちらも webpack の中で動きます。Next.js 16 は、webpack を使うと書かなければ Turbopack でビルドします。okeru はビルドのあとに動くので、どちらでも使えます。

1. パッケージを外し、`next.config.js` から `withPWA()` を取ります。そのためだけに webpack でビルドしていたなら、Turbopack に戻します
2. `public` に書き出されていたもの（`sw.js`・`workbox-*.js`・`worker-*.js`・`swe-worker-*.js`・`fallback-*.js`）を消します。`.gitignore` に入っていて、手元にだけ残っていることがよくあります。残っていると、okeru が全員の端末に残します
3. [Next.js の入れ方](frameworks/nextjs.md)のとおりに okeru を足し、layout で `startPwa()` を呼びます。`.gitignore` に要るのは `public/sw.js` だけになります
4. manifest は `public` に置きます。`app/manifest.ts` で作っているなら、中身を `public/manifest.webmanifest` に移してください。okeru からは見えず、okeru の作るものが代わりに配られます

next-pwa は、何も書かなくても、見たページと `/api/` の返事を残します。okeru は、書くまで**どちらも残しません**。

| next-pwa では                                  | okeru では                                                 |
| ---------------------------------------------- | ---------------------------------------------------------- |
| 見たページ、`cacheOnFrontEndNav`               | [`--visited '/articles/*'`](server-pages.md)               |
| `/api/` の返事、`runtimeCaching`               | [`--keep '/api/articles/*=network-first'`](api-answers.md) |
| `_offline` や `~offline` のページ、`fallbacks` | [`public/offline.html`](offline.md)。独立したファイルです  |
| `sw`                                           | 同じ名前を [`--worker`](#名前か-scope-を変えていたとき) に |
| `reloadOnOnline`                               | ありません。入力している途中の画面を読み直すからです       |
| `worker` フォルダ、`customWorkerSrc`           | [`--add-to-worker`](worker-code.md)                        |
| 開発中の `disable`                             | 開発サーバーの前に `okeru clean`                           |

ログインのあるアプリで `--visited` や `--keep` を書く前に、[ログイン](signing-in.md)を読んでください。

## 古いキャッシュを消す

okeru は、自分が作っていないキャッシュには触りません。古いものは場所を取り、本人だけの返事が入っていても `forget()` では消えません。`startPwa()` の隣に、これを足してください。

```ts
// Workbox, and the names next-pwa uses. Add your own names, those in `cacheName`
const OLD =
  /^(?:workbox-|google-fonts-|static-|next-|pages|start-url$|apis$|others$|cross-origin$)/u;

async function dropOldCaches(): Promise<void> {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => OLD.test(name)).map((name) => caches.delete(name)));
}

if ('caches' in globalThis) void dropOldCaches();
```

- 先に、Chrome の開発者ツールの **Application → Cache storage** で名前を見てください。`cacheName` に自分で付けた名前は、`OLD` に足します
- キャッシュはサイト全体で共通です。同じサイトの別のアプリも Workbox を使っているなら、このアプリのキャッシュの名前だけを書いてください
- しばらく来ていない人が戻ってくるかもしれない間は、残しておいてください

> [!WARNING]
> `workbox-background-sync` の送り待ちに残っているものは、もう送られません。okeru も引き継ぎません。使っているなら、乗り換える前に、残りを送ってもらってください。

## 名前か scope を変えていたとき

**名前だけ**（`filename` か `sw`）なら、ビルドと画面の両方で、okeru に同じ名前を渡します。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru({ worker: 'service-worker.js' })] };
```

```ts
import { startPwa } from '@okeru/pwa';

startPwa({ worker: '/service-worker.js' });
```

**`scope` も**、アプリのフォルダとは違うものに変えていたなら、okeru はそのワーカーを引き継げず、古いアプリが出続けます。古いアドレスには片づけ用のファイルを置き、okeru には別の名前を付けます。

1. `node_modules/@okeru/pwa/dist/cleanup-sw.js` を、古いサービスワーカーの名前で `public` に写す
2. 上の 2 か所で、okeru に `okeru-sw.js` のような、一度も使っていない名前を付ける

開いている画面は 1 回読み直されます。しばらく来ていない人が戻ってくるかもしれない間は、このファイルを置いたままにしてください。

## 公開する前に

- manifest の **`id` と `start_url` を変えない**でください。変えると、ブラウザは別のアプリだと思います。どちらも書いていなければ、vite-plugin-pwa も okeru もアプリのフォルダを使うので、同じになります
- **古いアプリから試してください。** 古い版をビルドして `localhost` で配り、2 回開きます。次に、新しいビルドを同じアドレスで配り、2 回読み込みます。2 回目に新しいアプリが出て、**Application → Service workers** に並ぶワーカーが 1 つなら大丈夫です
