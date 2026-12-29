# React

Vite で作る React のページです。Next.js は[別のページ](nextjs.md)にあります。

## 用意する

`package.json` の隣に、1024x1024 の正方形の `icon.png` を置き、プラグインを足します。`react()` など、すでに `plugins` にあるものはそのまま残します。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## 状態を見せる

つながっていないこと、新しい版が来たこと、インストールのボタン。この 3 つは 1 つの部品で出せます。`<PwaNotice />` をアプリの好きな所に置いてください。

```tsx
// src/PwaNotice.tsx
import { startPwa } from '@okeru/pwa';
import { useSyncExternalStore } from 'react';

const pwa = startPwa();

export function PwaNotice() {
  const { online, ready, way } = useSyncExternalStore(pwa.subscribe, pwa.get);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {way === 'prompt' && <button onClick={() => void pwa.install()}>Install</button>}
    </aside>
  );
}
```

`startPwa()` は、いくつものファイルで呼んでもかまいません。動き出すのは 1 回で、いつも同じものが返ります。

- Safari や、ほかのアプリの中のブラウザでは `way` が別の言葉になるので、ボタンの代わりに手順を出します: [インストールのボタン](../install-button.md)
- `update()` はページを読み直します。必ずボタンから呼んでください: [更新](../updates.md)

## 試す

`npm run build` と `npx vite preview` を動かしてページを開き、サーバーを止めて読み直します。`npm run dev` は、オフラインでは動きません。

サンプルの[アルバム](https://github.com/aozame-io/okeru/tree/main/examples/album)と[やること](https://github.com/aozame-io/okeru/tree/main/examples/todo)は React で作っています。
