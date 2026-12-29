# Vue

Vite で作る Vue のページです。Nuxt は[別のページ](nuxt.md)にあります。

## 用意する

`package.json` の隣に、1024x1024 の正方形の `icon.png` を置き、プラグインを足します。`vue()` など、すでに `plugins` にあるものはそのまま残します。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## 状態を見せる

つながっていないこと、新しい版が来たこと、インストールのボタン。この 3 つは 1 つの部品で出せます。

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

- Safari や、ほかのアプリの中のブラウザでは `way` が別の言葉になるので、ボタンの代わりに手順を出します: [インストールのボタン](../install-button.md)
- `update()` はページを読み直します。必ずボタンから呼んでください: [更新](../updates.md)

## 試す

`npm run build` と `npx vite preview` を動かしてページを開き、サーバーを止めて読み直します。`npm run dev` は、オフラインでは動きません。

サンプルの[タイマー](https://github.com/aozame-io/okeru/tree/main/examples/timer)は Vue で作っています。
