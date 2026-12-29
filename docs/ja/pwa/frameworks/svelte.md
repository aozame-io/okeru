# Svelte

Vite で作る Svelte のページです。SvelteKit は[別のページ](sveltekit.md)にあります。

## 用意する

`package.json` の隣に、1024x1024 の正方形の `icon.png` を置き、プラグインを足します。`svelte()` など、すでに `plugins` にあるものはそのまま残します。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## 状態を見せる

`startPwa()` の返すものは、そのまま Svelte のストアになります。`$pwa` がいつも今の状態です。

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

- Safari や、ほかのアプリの中のブラウザでは `way` が別の言葉になるので、ボタンの代わりに手順を出します: [インストールのボタン](../install-button.md)
- `update()` はページを読み直します。必ずボタンから呼んでください: [更新](../updates.md)

## 試す

`npm run build` と `npx vite preview` を動かしてページを開き、サーバーを止めて読み直します。`npm run dev` は、オフラインでは動きません。

サンプルの[メモ](https://github.com/aozame-io/okeru/tree/main/examples/memo)は Svelte で作っています。
