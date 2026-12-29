# hono

hono は、ブラウザ（`hono/jsx/dom`）でもサーバーでも画面を描けます。okeru はどちらでも使えます。

## ブラウザで描く

`package.json` の隣に、1024x1024 の正方形の `icon.png` を置き、ビルドのあとに `okeru` を動かします。これは Bun でビルドする例です。

```json
{ "scripts": { "build": "bun build index.html --outdir dist --minify && okeru" } }
```

Vite を使うなら、コマンドの代わりに、[React](react.md) と同じプラグインを足します。

つながっていないこと、新しい版が来たこと、インストールのボタン。この 3 つは 1 つの部品で出せます。

```jsx
// src/PwaNotice.jsx
import { startPwa } from '@okeru/pwa';
import { useSyncExternalStore } from 'hono/jsx/dom';

const pwa = startPwa();

export function PwaNotice() {
  const { online, ready, way } = useSyncExternalStore(pwa.subscribe, pwa.get, pwa.get);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {way === 'prompt' && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

サンプルの[家計簿](https://github.com/aozame-io/okeru/tree/main/examples/budget)と[実機チェック](https://github.com/aozame-io/okeru/tree/main/examples/check)は、この形で作っています。

## サーバーで描く

サーバーがそのまま配るフォルダの名前を渡します。ここでは `public` で、ブラウザで動くコードもその中にビルドしています。

```json
{ "scripts": { "build": "bun build client.ts --outdir public && okeru public" } }
```

そのフォルダに `offline.html` を置いてください。残していないページの代わりに出ます。サーバーが描くページの head には、manifest へのリンクを書きます。

```html
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
```

ブラウザで動くコードで okeru を始め、新しい版が来たらボタンを出します。

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();
const button = document.querySelector<HTMLButtonElement>('#update')!;

pwa.subscribe(({ ready }) => {
  button.hidden = !ready;
});
button.addEventListener('click', () => pwa.update());
```

一度見たらまた開けるページは、コマンドに書きます: `okeru public --visited '/articles/*'`（[サーバーが描くページ](../server-pages.md)）
