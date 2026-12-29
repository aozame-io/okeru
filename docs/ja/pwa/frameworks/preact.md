# Preact

## 用意する

`package.json` の隣に、1024x1024 の正方形の `icon.png` を置き、プラグインを足します。`preact()` など、すでに `plugins` にあるものはそのまま残します。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## 状態を見せる

つながっていないこと、新しい版が来たこと、インストールのボタン。この 3 つは 1 つの部品で出せます。`preact/compat` は要りません。

```jsx
// src/PwaNotice.jsx
import { startPwa } from '@okeru/pwa';
import { useEffect, useState } from 'preact/hooks';

const pwa = startPwa();

export function PwaNotice() {
  const [{ online, ready, way }, setState] = useState(pwa.get());
  useEffect(() => pwa.subscribe(setState), []);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {way === 'prompt' && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

- Safari や、ほかのアプリの中のブラウザでは `way` が別の言葉になるので、ボタンの代わりに手順を出します: [インストールのボタン](../install-button.md)
- `update()` はページを読み直します。必ずボタンから呼んでください: [更新](../updates.md)

## 試す

`npm run build` と `npx vite preview` を動かしてページを開き、サーバーを止めて読み直します。`npm run dev` は、オフラインでは動きません。

サンプルの[予定表](https://github.com/aozame-io/okeru/tree/main/examples/calendar)は Preact で作っています。
