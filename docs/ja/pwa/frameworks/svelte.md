# Svelte

Vite を使う Svelte アプリ向けの説明です。SvelteKit については[専用のページ](sveltekit.md)を参照してください。

## セットアップ

先に[パッケージをインストール](../install.md)してください。`public` に、アイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置き、プラグインを追加します。`svelte()` など、すでに `plugins` にあるものは残してください。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## アプリの状態を表示する

`startPwa()` の戻り値は、そのまま Svelte のストアとして使えます。`$pwa` で常に現在の状態を参照できます。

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

- Safari やアプリ内ブラウザでは、`install()` がインストールの手順を表示します（[インストールボタン](../install-button.md)）
- `update()` はページを再読み込みします。ボタンが押されたときだけ呼び出してください（[更新](../updates.md)）

## 動作を確認する

`bun run build` と `bunx vite preview` を実行してページを開き、サーバーを止めてから再読み込みします。`bun run dev` はオフラインでは動きません。

サンプルアプリの[メモ](https://github.com/aozame-io/okeru/tree/main/examples/memo)は Svelte で作っています。
