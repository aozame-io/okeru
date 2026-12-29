# Nuxt

モジュールは、`nuxi generate` でもサーバーでも使えます。

## 用意する

`package.json` の隣に、1024x1024 の正方形の `icon.png` を置き、モジュールを足します。

```ts
// nuxt.config.ts
export default defineNuxtConfig({ modules: ['@okeru/pwa/nuxt'] });
```

設定は名前の隣に書きます: `modules: [['@okeru/pwa/nuxt', { offline: 'page.html' }]]`

manifest とアイコンは、モジュールがすべてのページの head に入れます。`localhost` でビルドを試したときに残ったサービスワーカーも片づけるので、`dev` のスクリプトはそのままで大丈夫です。

## 状態を見せる

サーバーでも分かる状態から始め、ブラウザに出てから変化を受け取ります。`<PwaNotice />` を `app.vue` に置いてください。

```vue
<!-- app/components/PwaNotice.vue -->
<script setup>
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();
const state = shallowRef(pwa.get());
let stop;
onMounted(() => {
  stop = pwa.subscribe((now) => {
    state.value = now;
  });
});
onUnmounted(() => stop?.());
</script>

<template>
  <aside>
    <p v-if="!state.online">You are offline. You can go on.</p>
    <button v-if="state.ready" @click="pwa.update()">Show the new version</button>
    <button v-if="state.way === 'prompt'" @click="pwa.install()">Install</button>
  </aside>
</template>
```

## つながらないとき

`nuxi generate` は `200.html` を書き出し、残していないアドレスではこれが出ます。サーバーを動かすなら `public/offline.html` を作り、一度見たらまた開けるページを [`visited`](../server-pages.md) に書きます。

`@vite-pwa/nuxt` を使っているなら、先に外してください。そこからの乗り換えは、まだ試していません。
