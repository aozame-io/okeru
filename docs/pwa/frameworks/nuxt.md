# Nuxt

The module works for `nuxi generate` and for a server.

## Set up

[Install](../install.md) the package. Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public`, and add the module:

```ts
// nuxt.config.ts
export default defineNuxtConfig({ modules: ['@okeru/pwa/nuxt'] });
```

Options go next to its name: `modules: [['@okeru/pwa/nuxt', { offline: 'page.html' }]]`

The module puts the manifest and the icons into the head of every page. It also clears the service worker that a build you tried on `localhost` left behind, so the script `dev` stays as it is.

## Show what happens

The component begins with the state that the server knows, and listens once it is in the browser. Put `<PwaNotice />` into `app.vue`:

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

## Without a network

`nuxi generate` writes a `200.html`, which is shown for addresses that are not kept. With a server, make a `public/offline.html`, and name the pages that open again once they were seen in [`visited`](../server-pages.md).

If you use `@vite-pwa/nuxt`, take it out first. The way from it has not been tried.
