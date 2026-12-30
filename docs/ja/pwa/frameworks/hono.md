# hono

hono は、ブラウザ（`hono/jsx/dom`）とサーバーのどちらでもレンダリングできます。okeru は両方に対応しています。先に[パッケージをインストール](../install.md)してください。

## ブラウザでレンダリングする場合

`public` に、アイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置き、ビルドのあとに `okeru` を実行します。次の例では Bun でビルドしています。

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
  const { online, ready, canInstall } = useSyncExternalStore(pwa.subscribe, pwa.get, pwa.get);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {canInstall && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

サンプルアプリの[家計簿](https://github.com/aozame-io/okeru/tree/main/examples/budget)と[実機チェック](https://github.com/aozame-io/okeru/tree/main/examples/check)は、この方法で作っています。

## サーバーでレンダリングする場合

ルートの定義より前に、1 行追加します。

```tsx
import { okeru } from '@okeru/pwa/hono';
import { Hono } from 'hono';

const app = new Hono();
app.use(okeru());
```

サーバーが静的ファイルとして配信するフォルダーに、アイコンの画像（`icon.svg` か `icon.png`）と、オフラインのときに表示する `offline.html` を置きます。ビルドでは、そのフォルダーを指定します。

```json
{ "scripts": { "build": "okeru public" } }
```

設定はこれだけです。アプリをインストールできるようになり、`<head>` のあるページには必要なタグが自動で入ります。`<head>` にマニフェストへのリンクを自分で書いている場合は、削除してください。リンクのあるページには、タグを追加しません。`compress()` を使う場合は、`okeru()` より前に書いてください。

一度表示したページをオフラインでも開けるようにするには、`okeru public --visited '/articles/*'` のように指定します（[サーバーがレンダリングするページ](../server-pages.md)）。インストールボタンを付けるには、ブラウザ用のコードで [`startPwa()`](../install-button.md) を呼び出し、`okeru` を実行する前に、そのコードを同じフォルダーにビルドしてください。

okeru を変更するたびに、Bun で動く hono のサーバーでテストしています。Node と Cloudflare Workers では、手動で動作を確認しました。
