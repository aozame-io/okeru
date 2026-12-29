# Vue

Vite を使う Vue アプリ向けの説明です。Nuxt については[専用のページ](nuxt.md)を参照してください。

## セットアップ

先に[パッケージをインストール](../install.md)してください。`package.json` と同じ場所に 1024x1024 の正方形の `icon.png` を置き、プラグインを追加します。`vue()` など、すでに `plugins` にあるものは残してください。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## アプリの状態を表示する

オフラインであることの表示、新しいバージョンの通知、インストールボタンは、1 つのコンポーネントにまとめられます。アプリの任意の場所に置いて使います。

```vue
<!-- src/PwaNotice.vue -->
<script setup>
import { startPwa } from '@okeru/pwa';
import { onScopeDispose, shallowRef } from 'vue';

const pwa = startPwa();
const state = shallowRef(pwa.get());
onScopeDispose(
  pwa.subscribe((now) => {
    state.value = now;
  }),
);
</script>

<template>
  <aside>
    <p v-if="!state.online">You are offline. You can go on.</p>
    <button v-if="state.ready" @click="pwa.update()">Show the new version</button>
    <button v-if="state.way === 'prompt'" @click="pwa.install()">Install</button>
  </aside>
</template>
```

- Safari やアプリ内ブラウザでは `way` の値が変わるため、ボタンは表示されません。代わりに手順を表示してください（[インストールボタン](../install-button.md)）
- `update()` はページを再読み込みします。ボタンが押されたときだけ呼び出してください（[更新](../updates.md)）

## 動作を確認する

`npm run build` と `npx vite preview` を実行してページを開き、サーバーを止めてから再読み込みします。`npm run dev` はオフラインでは動きません。

サンプルアプリの[タイマー](https://github.com/aozame-io/okeru/tree/main/examples/timer)は Vue で作っています。
