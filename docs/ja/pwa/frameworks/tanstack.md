# TanStack

TanStack Router と TanStack Start を React で使う場合の説明です。どちらでも、okeru は Vite のプラグインとして追加します。Solid と Vue での動作は確認していません。

先に[パッケージをインストール](../install.md)し、`public` にアイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置いてください。

## TanStack Router

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';

export default {
  plugins: [tanstackRouter({ target: 'react', autoCodeSplitting: true }), react(), okeru()],
};
```

`autoCodeSplitting` で分割されたルートも含めて、すべての URL をオフラインで開けます。そのほかの手順は [React](react.md) と同じです。

## TanStack Start

`tanstackStart()` のあとにプラグインを追加します。順序が逆の場合、ビルドはエラーになります。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';

export default { plugins: [tanstackStart(), react(), okeru()] };
```

マニフェストへのリンクは、`src/routes/__root.tsx` の `head` に追加します。`component` など、すでにあるものは残してください。

```tsx
// src/routes/__root.tsx
import { createRootRoute } from '@tanstack/react-router';

export const Route = createRootRoute({
  head: () => ({
    links: [{ rel: 'manifest', href: '/manifest.webmanifest', crossOrigin: 'use-credentials' }],
  }),
});
```

### サーバーを使わない場合

`dist/client` を公開します。Nitro は使わないでください。TanStack Start が静的なページを出力する前に、Nitro のサーバーのビルドが終わるためです。

- **`prerender: { enabled: true }`** を指定すると、各ページがファイルとして出力され、すべてキャッシュされます
- **`spa: { enabled: true }`** を指定すると、共通のページ `_shell.html` だけが出力されます。オフラインでは、okeru がどの URL でもこのページを表示します。公開先でも、すべての URL でこのページを返すように設定してください

サーバー関数はサーバーがないと動きません。使えるのは、ブラウザで動く処理だけです。

### サーバーを使う場合

`nitro/vite` の `nitro()` を使う構成（`.output/server/index.mjs` で起動）と、Nitro を使わずに [srvx](https://srvx.h3.dev) で起動する構成で、動作を確認しています。どちらも okeru の追加の設定は不要です。

`public/offline.html` を用意してください。オフラインのとき、キャッシュされていないページの代わりに表示されます。一度表示したページをオフラインでも開けるようにするには、[`visited`](../server-pages.md) にその URL を指定します。

リンクを押して移動するときは、ページ全体は読み込まれません。`loader` がサーバー関数を呼び出す場合は、そのデータだけをサーバーから取得します。オフラインでもこのようなページへリンクで移動できるようにするには、サーバー関数のレスポンスもキャッシュします。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  pwa: { visited: ['/articles/*'], keep: { '/_serverFn/*': 'network-first' } },
});
```

オフラインで使えるのは、一度リンクで開いたページのデータだけです。また、対象になるのは、メソッドが `GET`（省略時の値）のサーバー関数だけです。

> [!WARNING]
> この設定では、`GET` の**すべての**サーバー関数のレスポンスがキャッシュされます。ログインしているユーザー専用の内容を返す関数がある場合は、先に[ログアウトと個人データ](../signing-in.md)を読んでください。

## アプリの状態を表示する

`<PwaNotice />` を `src/routes/__root.tsx` に置いてください。`startPwa()` は、サーバーでのレンダリング中は何もしません。

```tsx
// src/PwaNotice.tsx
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

ビルドしたアプリを起動してページを開きます。そのあと、サーバーを止めて再読み込みします。`vite dev` はオフラインでは動きません。
