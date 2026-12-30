# Next.js

okeru は `next build` のあとに実行するため、Turbopack と webpack のどちらでも使えます。静的エクスポート（`output: 'export'`）かサーバーかは自動で判別します。

## セットアップ

先に[パッケージをインストール](../install.md)してください。`public` に アイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置き、`scripts` に `okeru` を追加します。

```json
{ "scripts": { "dev": "okeru clean && next dev", "build": "next build && okeru" } }
```

- `okeru clean` は、`localhost` で試したビルドのサービスワーカーを削除します。実行しないと、古いアプリが表示され続けます
- サーバーを使う場合、サービスワーカーは `public` に出力されます。`.gitignore` に `public/sw.js` を追加してください

## アプリの状態を表示する

`startPwa()` は、クライアントコンポーネント（`'use client'`）の中で呼び出します。

```jsx
// app/pwa-notice.jsx
'use client';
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
      {canInstall && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

このコンポーネントをレイアウトに置くと、すべてのページに表示されます。マニフェストもレイアウトで指定します。

```jsx
// app/layout.jsx
import { PwaNotice } from './pwa-notice';

export const metadata = { manifest: '/manifest.webmanifest' };

export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <PwaNotice />
      </body>
    </html>
  );
}
```

## サーバーを使う場合

- `public/offline.html` を用意します。オフラインのとき、キャッシュされていないページの代わりに表示されます。Next.js のページとしてではなく、独立した HTML ファイルとして作ってください
- 一度表示したページをオフラインでも開けるようにするには、`okeru --visited '/articles/*'` のように指定します。Next.js がリクエストごとにレンダリングするページには `no-store` が付くため、キャッシュされません（[サーバーがレンダリングするページ](../server-pages.md)）
- `days` や `entries` などを指定するには、[スクリプトを自分で書く](../api/options.md#コマンドラインで指定できない設定)必要があります

next-pwa を使っていたアプリの場合は、先に[ほかのライブラリからの移行](../moving.md#next-pwa-からの移行)を読んでください。
