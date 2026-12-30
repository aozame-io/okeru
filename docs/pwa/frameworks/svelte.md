# Svelte

This is for Svelte with Vite. For SvelteKit, see [its own page](sveltekit.md).

## Set up

[Install](../install.md) the package. Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public`, and add the plugin. Leave `svelte()` and what else you have in `plugins`.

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
  {#if $pwa.canInstall}<button onclick={pwa.install}>Install</button>{/if}
</aside>
```

- Safari cannot be asked to install an app, so `install()` shows the person the steps there: [An install button](../install-button.md)
- `update()` reloads the page. Call it from a button only: [Updates](../updates.md)

## Try it

Run `bun run build` and `bunx vite preview`, open the page, stop the server and reload. `bun run dev` never works offline.

The sample app [memo](https://github.com/aozame-io/okeru/tree/main/examples/memo) is made with Svelte.
