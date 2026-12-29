# Next.js

okeru は `next build` のあとに動くので、Turbopack でも webpack でも使えます。ファイルに書き出すのか（`output: 'export'`）、サーバーを動かすのかは、okeru が自分で見分けます。

## 用意する

`package.json` の隣に、1024x1024 の正方形の `icon.png` を置き、scripts に `okeru` を足します。

```json
{ "scripts": { "dev": "okeru clean && next dev", "build": "next build && okeru" } }
```

- `okeru clean` は、`localhost` でビルドを試したときに残ったサービスワーカーを片づけます。残っていると、古いアプリが出続けます
- サーバーを動かすときは、サービスワーカーが `public` に書き出されます。`.gitignore` に `public/sw.js` を足してください

## 状態を見せる

`startPwa()` は、ブラウザで動く部品（`'use client'`）の中で呼びます。

```jsx
// app/pwa-notice.jsx
'use client';
import { startPwa } from '@okeru/pwa';
import { useSyncExternalStore } from 'react';

const pwa = startPwa();
const first = pwa.get();

export function PwaNotice() {
  const { online, ready, way } = useSyncExternalStore(pwa.subscribe, pwa.get, () => first);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {way === 'prompt' && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

これを layout に置くと、どのページにも付きます。manifest も layout に書きます。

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

## サーバーを動かすとき

- `public/offline.html` を作ります。つながらず、残してもいないページの代わりに出ます。Next.js のページではなく、独立したファイルです
- 一度見たらまた開けるページを書きます: `okeru --visited '/articles/*'`。Next.js がリクエストごとに描くページには `no-store` が付き、これは決して残りません（[サーバーが描くページ](../server-pages.md)）
- `days` や `entries` などは、[自分のスクリプト](../api/options.md#コマンドで書けない設定)で書きます

next-pwa を使っていたなら、先に[ほかのライブラリから乗り換える](../moving.md#next-pwa-から)を読んでください。
