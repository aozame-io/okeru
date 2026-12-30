# React Router

React Router には、Vite のアプリでライブラリとして使う方法と、アプリ全体をビルドするフレームワークとして使う方法（`react-router build`）があります。どちらの場合も、okeru は Vite のプラグインとして追加します。

先に[パッケージをインストール](../install.md)し、`public` にアイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置いてください。

## ライブラリとして使う場合

`createBrowserRouter()` や `<BrowserRouter>` を使うアプリでは、特別な設定は不要です。[React](react.md) の手順に従ってください。オフラインでも、すべての URL を開けます。

## フレームワークとして使う場合

`reactRouter()` のあとにプラグインを追加します。順序が逆の場合、ビルドはエラーになります。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';
import { reactRouter } from '@react-router/dev/vite';

export default { plugins: [reactRouter(), okeru()] };
```

マニフェストへのリンクは、`app/root.tsx` に書きます。

```tsx
// app/root.tsx
export const links = () => [
  { rel: 'manifest', href: '/manifest.webmanifest', crossOrigin: 'use-credentials' },
];
```

### サーバーを使わない場合

`ssr: false` を指定した場合は、`build/client` を公開します。`prerender` に指定したページは `loader` のデータと一緒にキャッシュされるため、ページ間のリンクもオフラインで動作します。

`/boards/7` のようなそのほかの URL では、React Router が出力する共通のページが表示されます。ただし、`prerender` を使っていて `/` を含めていない場合は、共通のページが `index.html` になるため、`okeru({ offline: 'index.html' })` と指定してください。

### サーバーを使う場合

`public/offline.html` を用意してください。オフラインのとき、キャッシュされていないページの代わりに表示されます。一度表示したページをオフラインでも開けるようにするには、[`visited`](../server-pages.md) にその URL を指定します。

リンクを押して移動するときは、ページ全体は読み込まれません。React Router は、`loader` のデータ（`/articles/7.data`）と、まだ読み込んでいないルートの情報（`/__manifest`）をサーバーから取得します。オフラインでもリンクで移動できるようにするには、これらのレスポンスもキャッシュします。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  pwa: {
    visited: ['/articles/*'],
    keep: { '/articles/*.data': 'network-first', '/__manifest': 'network-first' },
  },
});
```

オフラインで使えるのは、一度リンクで開いたページのデータだけです。最初に直接開いたページは HTML だけがキャッシュされ、リンクで移動するときに使うデータはキャッシュされません。

> [!WARNING]
> 指定するのは、誰が見ても同じ内容のページだけにしてください。それ以外のページについては[ログアウトと個人データ](../signing-in.md)を読んでください。

動作は `@react-router/serve` で確認しています。

## アプリの状態を表示する

`<PwaNotice />` を `app/root.tsx` かレイアウトに置いてください。`startPwa()` は、サーバーでのレンダリング中は何もしません。

```tsx
// app/PwaNotice.tsx
import { startPwa } from '@okeru/pwa';
import { useSyncExternalStore } from 'react';

const pwa = startPwa();
const first = pwa.get();

export function PwaNotice() {
  const { online, ready, canInstall } = useSyncExternalStore(pwa.subscribe, pwa.get, () => first);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {canInstall && <button onClick={() => void pwa.install()}>Install</button>}
    </aside>
  );
}
```

## 動作を確認する

ビルドしたアプリを起動し（サーバーを使う場合は `bunx react-router-serve build/server/index.js`）、ページを開きます。そのあと、サーバーを止めて再読み込みします。`react-router dev` はオフラインでは動きません。
