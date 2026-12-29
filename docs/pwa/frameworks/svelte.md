# Svelte

This is for Svelte with Vite. For SvelteKit, see [its own page](sveltekit.md).

## Set up

[Install](../install.md) the package. Put a square `icon.png` of 1024x1024 beside `package.json`, and add the plugin. Leave `svelte()` and what else you have in `plugins`.

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## Show what happens

What `startPwa()` gives is a store of Svelte as it is, so `$pwa` is always the present state.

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

- In Safari and inside other apps, `way` is another word, and you show steps in place of a button: [An install button](../install-button.md)
- `update()` reloads the page. Call it from a button only: [Updates](../updates.md)

## Try it

Run `npm run build` and `npx vite preview`, open the page, stop the server and reload. `npm run dev` never works offline.

The sample app [memo](https://github.com/aozame-io/okeru/tree/main/examples/memo) is made with Svelte.
