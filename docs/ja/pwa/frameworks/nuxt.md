# Nuxt

モジュールは、`nuxi generate` とサーバーの両方に対応しています。

## セットアップ

先に[パッケージをインストール](../install.md)してください。`public` に アイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置き、モジュールを追加します。

```ts
// nuxt.config.ts
export default defineNuxtConfig({ modules: ['@okeru/pwa/nuxt'] });
```

オプションは、`modules: [['@okeru/pwa/nuxt', { offline: 'page.html' }]]` のようにモジュール名と一緒に指定します。

モジュールは、すべてのページの `<head>` にマニフェストとアイコンを追加します。`localhost` で試したビルドのサービスワーカーも自動で削除するため、`dev` スクリプトを変更する必要はありません。

## アプリの状態を表示する

このコンポーネントは、サーバーでのレンダリング時の状態を初期値とし、ブラウザで表示されてから状態の変化を受け取ります。`<PwaNotice />` を `app.vue` に置いてください。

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
    <button v-if="state.canInstall" @click="pwa.install()">Install</button>
  </aside>
</template>
```

## オフライン用のページ

`nuxi generate` が出力する `200.html` は、キャッシュされていない URL で表示されます。サーバーを使う場合は `public/offline.html` を用意し、一度表示したページをオフラインでも開けるようにするには [`visited`](../server-pages.md) にその URL を指定してください。

`@vite-pwa/nuxt` を使っている場合は、先に取り除いてください。`@vite-pwa/nuxt` からの移行は確認していません。
