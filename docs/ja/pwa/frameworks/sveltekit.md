# SvelteKit

okeru の組み込み方は、アプリをサーバーで動かすかどうかによって異なります。

## 静的サイトの場合

`@sveltejs/adapter-static` を使う場合は、ビルドのあとに `okeru` を実行します。

```json
{ "scripts": { "dev": "okeru clean && vite dev", "build": "vite build && okeru" } }
```

## サーバーを使う場合

サーバー用のビルドではファイルのサイズが記録されるため、okeru をビルドの途中で実行する必要があります。次のようにアダプターを okeru でラップします。

```js
import { okeru } from '@okeru/pwa/sveltekit';
// vite.config.js
import node from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

export default { plugins: [sveltekit({ adapter: okeru(node()) })] };
```

オプションは、`okeru(node(), { visited: ['/articles/*'] })` のように第 2 引数で渡します。動作は `@sveltejs/adapter-node` で確認しています。

## アイコンとマニフェスト

先に[パッケージをインストール](../install.md)してください。`static` に、アイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置き、`src/app.html` の `<head>` に次のタグを追加します。

```html
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
```

SvelteKit は、存在しないファイルへのリンクがあるとエラーになります。[アプリ名](../name-and-icon.md)だけの内容でもかまわないので、`static` に `manifest.webmanifest` を置いてください。

## アプリの状態を表示する

`startPwa()` の戻り値は、そのまま Svelte のストアとして使えます。サーバーでのレンダリング中は何もしません。次のコンポーネントを `+layout.svelte` に置いてください。

```svelte
<!-- src/PwaNotice.svelte -->
<script>
  import { startPwa } from '@okeru/pwa';

  const pwa = startPwa();
</script>

<aside>
  {#if !$pwa.online}<p>You are offline. You can go on.</p>{/if}
  {#if $pwa.ready}<button onclick={pwa.update}>Show the new version</button>{/if}
  {#if $pwa.canInstall}<button onclick={pwa.install}>Install</button>{/if}
</aside>
```

静的サイトでは、アダプターの `fallback` に `200.html` を指定しておくと、オフラインのときにそのページが表示されます。サーバーを使う場合は `static/offline.html` を用意してください。
