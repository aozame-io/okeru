# Vue

This is for Vue with Vite. For Nuxt, see [its own page](nuxt.md).

## Set up

[Install](../install.md) the package. Put a square `icon.png` of 1024x1024 beside `package.json`, and add the plugin. Leave `vue()` and what else you have in `plugins`.

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## Show what happens

One component is enough to say that there is no network, that a new version is here, and to offer the installation.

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

- In Safari and inside other apps, `way` is another word, and you show steps in place of a button: [An install button](../install-button.md)
- `update()` reloads the page. Call it from a button only: [Updates](../updates.md)

## Try it

Run `npm run build` and `npx vite preview`, open the page, stop the server and reload. `npm run dev` never works offline.

The sample app [timer](https://github.com/aozame-io/okeru/tree/main/examples/timer) is made with Vue.
