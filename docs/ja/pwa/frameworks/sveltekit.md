# SvelteKit

サーバーを動かすかどうかで、足し方が変わります。

## ファイルだけのとき

`@sveltejs/adapter-static` を使うなら、ビルドのあとに `okeru` を動かします。

```json
{ "scripts": { "dev": "okeru clean && vite dev", "build": "vite build && okeru" } }
```

## サーバーを動かすとき

ビルドの途中でファイルの大きさがサーバーに記録されるので、okeru はその中で、アダプターを包んで動かします。

```js
import { okeru } from '@okeru/pwa/sveltekit';
// vite.config.js
import node from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

export default { plugins: [sveltekit({ adapter: okeru(node()) })] };
```

設定は 2 つ目に渡します: `okeru(node(), { visited: ['/articles/*'] })`。試しているのは `@sveltejs/adapter-node` です。

## アイコンと manifest

`package.json` の隣に、1024x1024 の正方形の `icon.png` を置き、`src/app.html` の head にこれを書きます。

```html
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
```

SvelteKit は、まだ無いファイルへのリンクがあると止まります。[名前](../name-and-icon.md)だけでもよいので、`static` に `manifest.webmanifest` を置いてください。

## 状態を見せる

`startPwa()` の返すものは、そのまま Svelte のストアになります。サーバーがページを描いている間は、何もしません。この部品を `+layout.svelte` に置いてください。

```svelte
<!-- src/PwaNotice.svelte -->
<script>
  import { startPwa } from '@okeru/pwa';

  const pwa = startPwa();
</script>

<aside>
  {#if !$pwa.online}<p>You are offline. You can go on.</p>{/if}
  {#if $pwa.ready}<button onclick={pwa.update}>Show the new version</button>{/if}
  {#if $pwa.way === 'prompt'}<button onclick={pwa.install}>Install</button>{/if}
</aside>
```

つながらないとき、ファイルだけのアプリでは、アダプターの `fallback` に書いた `200.html` が出ます。サーバーを動かすアプリでは、`static/offline.html` を作ってください。
