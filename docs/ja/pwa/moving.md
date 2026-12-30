# ほかのライブラリからの移行

vite-plugin-pwa または next-pwa を使って、すでに公開しているアプリ向けの説明です。以前アクセスしたユーザーの端末には、古いサービスワーカーとキャッシュが残っています。このページでは、主にその扱いを説明します。

> [!CAUTION]
> 新しいサービスワーカーは、以前と**同じ URL** に置いてください。変更していなければ `/sw.js` です。別の URL に置くと、以前アクセスしたユーザーには**古いアプリが表示され続け**、エラーも出ません。ファイル名や `scope` を変更していた場合は、公開する前に[サービスワーカーのファイル名や scope を変更していた場合](#サービスワーカーのファイル名や-scope-を変更していた場合)を読んでください。

## ユーザーへの影響

同じ URL で古いアプリを置き換え、実際に動作を確認した結果です。

- **移行後、最初に開いたとき**: vite-plugin-pwa のように古いサービスワーカーがページをキャッシュしている場合は、もう一度だけ古いアプリが表示されます。その間に新しいアプリがダウンロードされ、次の読み込みから切り替わります。next-pwa は先にサーバーからページを取得するため、すぐに新しいアプリが表示されます
- **開いたままのページ**: 新しいアプリが届いても、古いコードが動き続けます。`registerType: 'autoUpdate'` で `virtual:pwa-register` を使っている場合は、そのコードがページを再読み込みするため、入力中の内容は失われます。それ以外の場合はページがそのまま残りますが、遅延読み込みするファイルは、再読み込みするまで見つからないことがあります
- **`registerType: 'prompt'` を使っている場合**: 移行時に限り、古いアプリの更新通知は表示されません
- **古いキャッシュ**: [削除する](#古いキャッシュを削除する)まで端末に残ります

初めの 2 つは古いコードの動作なので、okeru からは変更できません。okeru に移行したあとの更新では、開いているページは[元のファイルを使い続け、自動で再読み込みされることもありません](updates.md)。

以上はすべて Chromium で確認しました。Firefox と WebKit（Safari のエンジン）で確認したのは、最初に開いたときの動作が同じであること、`virtual:pwa-register` を使わないページがそのまま残ること、下記のコードで古いキャッシュが削除されることです。そのほかの点は、この 2 つのエンジンでは確認していません。Safari と iPhone の実機でも確認していません。

## vite-plugin-pwa からの移行

バージョン 2.0.0 をもとにした説明です。

```sh
bun remove vite-plugin-pwa workbox-window
bun add -d @okeru/pwa@alpha
```

`vite.config.ts` の `VitePWA()` を `okeru()` に置き換えます。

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

| `VitePWA()` の設定                      | okeru での設定                                                                                                                                                                       |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `manifest`                              | そのまま `manifest` に指定する。`icons` を省略すると、[1 枚の画像から生成する](name-and-icon.md#アイコン)                                                                            |
| `filename`                              | 同じファイル名を [`worker`](#サービスワーカーのファイル名や-scope-を変更していた場合) に指定する                                                                                     |
| `registerType`、`injectRegister`        | 不要。開いているページを再読み込みするのは、[`reload`](updates.md#操作する人がいない画面) の関数が許可したときと、[`within`](updates.md#更新の期限を設定する) の期限になったときだけ |
| `workbox.globPatterns`                  | 不要。画像やフォントを含め、ビルドで出力されたファイルをすべてキャッシュする。除外するファイルは `leaveOut` で指定する                                                               |
| `workbox.maximumFileSizeToCacheInBytes` | [`needs`](big-files.md)                                                                                                                                                              |
| `workbox.navigateFallback`              | [`offline`](offline.md)。シングルページアプリでは自動で設定される。オンラインでも端末のキャッシュから表示する場合は [`pages`](offline.md#url-ごとに表示するページを指定する)         |
| `workbox.navigateFallbackDenylist`      | [`ignore`](offline.md#サービスワーカーの対象から外す)                                                                                                                                |
| `workbox.runtimeCaching`                | [`keep`](api-answers.md)                                                                                                                                                             |
| `strategies: 'injectManifest'`          | okeru にない機能だけを [`addToWorker`](worker-code.md) で追加する                                                                                                                    |
| `pwaAssets`                             | [`icon`](name-and-icon.md#アイコン)                                                                                                                                                  |

ページ側のコードでは、`registerSW()` と `useRegisterSW()` を `startPwa()` に置き換えます。`needRefresh` は `ready` に、`updateServiceWorker()` は `update()` に対応します。更新ボタンの例は[更新](updates.md)にあります。`tsconfig.json` の `vite-plugin-pwa/client` も削除してください。

> [!IMPORTANT]
> シングルページアプリの場合は、`/settings` のような URL をシークレットウィンドウで開いて確認してください。vite-plugin-pwa は、公開先にその URL に対応するファイルがなくても端末のキャッシュからページを表示します。一方 okeru は、対応するファイルのない URL では、オンラインのときはサーバーにリクエストします。そのため、アプリのすべての URL に対して `index.html` を返すよう、公開先を設定する必要があります。`pages: { '/*': 'index.html' }` を指定すれば、これまでどおり端末のキャッシュから表示しますが、初回アクセスのためには公開先の設定も必要です。

## next-pwa からの移行

next-pwa 5.6.0 と @ducanh2912/next-pwa 10.2.9 をもとにした説明です。どちらも webpack の中で動作します。Next.js 16 は、webpack を使うよう指定しない限り Turbopack でビルドします。okeru はビルドのあとに実行するため、どちらでも使えます。

1. パッケージを削除し、`next.config.js` から `withPWA()` を取り除きます。next-pwa のためだけに webpack を使っていた場合は、Turbopack に戻します
2. next-pwa が `public` に出力したファイル（`sw.js`、`workbox-*.js`、`worker-*.js`、`swe-worker-*.js`、`fallback-*.js`）を削除します。`.gitignore` に入っていて、手元のパソコンにだけ残っていることがよくあります。残したままにすると、okeru がすべてのユーザーの端末にキャッシュします
3. [Next.js](frameworks/nextjs.md) のページに従って okeru を追加し、レイアウトで `startPwa()` を呼び出します。`.gitignore` に必要なのは `public/sw.js` だけです
4. マニフェストを `public` に置きます。`app/manifest.ts` で生成している場合は、内容を `public/manifest.webmanifest` に移してください。okeru は `app/manifest.ts` を認識しないため、移さないと okeru が生成したマニフェストに置き換わります

next-pwa は、初期設定で、一度表示したページと `/api/` のレスポンスをキャッシュします。okeru は、指定しない限り**どちらもキャッシュしません**。

| next-pwa の設定・機能                          | okeru での設定                                                                                     |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 一度表示したページ、`cacheOnFrontEndNav`       | [`--visited '/articles/*'`](server-pages.md)                                                       |
| `/api/` のレスポンス、`runtimeCaching`         | [`--keep '/api/articles/*=network-first'`](api-answers.md)                                         |
| `_offline` や `~offline` のページ、`fallbacks` | [`public/offline.html`](offline.md)（独立した HTML ファイル）                                      |
| `sw`                                           | 同じファイル名を [`--worker`](#サービスワーカーのファイル名や-scope-を変更していた場合) に指定する |
| `reloadOnOnline`                               | なし。入力中のページも再読み込みしてしまうため                                                     |
| `worker` フォルダー、`customWorkerSrc`         | [`--add-to-worker`](worker-code.md)                                                                |
| 開発時の `disable`                             | 開発サーバーの起動前に `okeru clean` を実行する                                                    |

ログイン機能のあるアプリでは、`--visited` や `--keep` を指定する前に[ログアウトと個人データ](signing-in.md)を読んでください。

## 古いキャッシュを削除する

okeru は、ほかのライブラリが作成したキャッシュを変更しません。古いキャッシュは端末の容量を使うだけでなく、`forget()` では削除されない個人データを含んでいる可能性があります。`startPwa()` の近くに次のコードを追加してください。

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

- 先に、Chrome のデベロッパーツールの **Application → Cache storage** でキャッシュ名を確認してください。`cacheName` で独自の名前を付けていた場合は、`OLD` に追加します
- キャッシュはサイト全体で共有されます。同じサイトの別のアプリも Workbox を使っている場合は、このアプリのキャッシュ名だけを指定してください
- 移行後にまだアクセスしていないユーザーが戻ってくる可能性がある間は、このコードを残しておいてください

> [!WARNING]
> `workbox-background-sync` のキューに残っているリクエストは送信されなくなり、okeru にも引き継がれません。使っている場合は、移行する前に、キューに残っているデータをユーザーに送信してもらってください。

## サービスワーカーのファイル名や scope を変更していた場合

**ファイル名（`filename` または `sw`）だけを変更していた場合**は、ビルド時とページの両方で、okeru に同じファイル名を指定します。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru({ worker: 'service-worker.js' })] };
```

```ts
import { startPwa } from '@okeru/pwa';

startPwa({ worker: '/service-worker.js' });
```

**`scope` もアプリのフォルダー以外に変更していた場合**、okeru は以前のサービスワーカーを引き継げず、古いアプリが表示され続けます。以前の URL には削除用のファイルを置き、okeru には別のファイル名を指定してください。

1. `node_modules/@okeru/pwa/dist/cleanup-sw.js` を、以前のサービスワーカーと同じファイル名で `public` にコピーします
2. 上記の 2 か所で、`okeru-sw.js` のように、これまで使ったことのないファイル名を okeru に指定します

開いているページは一度だけ再読み込みされます。移行後にまだアクセスしていないユーザーが戻ってくる可能性がある間は、このファイルを置いたままにしてください。

## 公開する前の確認

- マニフェストの **`id` と `start_url` は変更しないでください**。変更すると、ブラウザは別のアプリとして扱います。`id` も `start_url` も指定していない場合は、vite-plugin-pwa も okeru もアプリのフォルダーを使うため、同じアプリとして扱われます
- **古いアプリからの切り替えを試してください**。古いバージョンをビルドして `localhost` で配信し、2 回開きます。次に、新しいビルドを同じ URL で配信し、2 回読み込みます。2 回目に新しいアプリが表示され、**Application → Service workers** に表示されるサービスワーカーが 1 つだけであることを確認してください
