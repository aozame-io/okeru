# hono

hono は、ブラウザ（`hono/jsx/dom`）とサーバーのどちらでもレンダリングできます。okeru は両方に対応しています。

## ブラウザでレンダリングする場合

先に[パッケージをインストール](../install.md)してください。`package.json` と同じ場所に 1024x1024 の正方形の `icon.png` を置き、ビルドのあとに `okeru` を実行します。次の例では Bun でビルドしています。

```json
{ "scripts": { "build": "bun build index.html --outdir dist --minify && okeru" } }
```

Vite を使う場合は、コマンドの代わりに、[React](react.md) と同じようにプラグインを追加します。

オフラインであることの表示、新しいバージョンの通知、インストールボタンは、1 つのコンポーネントにまとめられます。アプリの任意の場所に置いて使います。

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

サンプルアプリの[家計簿](https://github.com/aozame-io/okeru/tree/main/examples/budget)と[実機チェック](https://github.com/aozame-io/okeru/tree/main/examples/check)は、この方法で作っています。

## サーバーでレンダリングする場合

ブラウザでレンダリングする場合と同じように、先に `icon.png` を置いてください。

サーバーが静的ファイルとして配信するフォルダーを指定します。この例では `public` で、ブラウザ用のコードもこのフォルダーにビルドしています。

```json
{ "scripts": { "build": "bun build client.ts --outdir public && okeru public" } }
```

このフォルダーに `offline.html` を置いてください。キャッシュされていないページの代わりに表示されます。サーバーがレンダリングするページの `<head>` には、マニフェストへのリンクを追加します。

```html
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
```

ブラウザ用のコードで okeru を起動し、新しいバージョンが届いたらボタンを表示します。

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();
const button = document.querySelector<HTMLButtonElement>('#update')!;

pwa.subscribe(({ ready }) => {
  button.hidden = !ready;
});
button.addEventListener('click', () => pwa.update());
```

一度表示したページをオフラインでも開けるようにするには、`okeru public --visited '/articles/*'` のようにコマンドラインで指定します（[サーバーがレンダリングするページ](../server-pages.md)）。
