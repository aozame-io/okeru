# SvelteKit

How you add okeru depends on whether the app runs on a server.

## As files

With `@sveltejs/adapter-static`, run `okeru` after the build:

```json
{ "scripts": { "dev": "okeru clean && vite dev", "build": "vite build && okeru" } }
```

## On a server

The build of a server writes down the sizes of the files, so okeru has to run inside it, around the adapter:

```js
import { okeru } from '@okeru/pwa/sveltekit';
// vite.config.js
import node from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

export default { plugins: [sveltekit({ adapter: okeru(node()) })] };
```

Options are the second thing you give: `okeru(node(), { visited: ['/articles/*'] })`. This has been tried with `@sveltejs/adapter-node`.

## The icon and the manifest

[Install](../install.md) the package. Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `static`, and this into the head of `src/app.html`:

```html
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
```

SvelteKit stops at a link to a file that is not there yet. So put a `manifest.webmanifest` into `static`, if only with [the name](../name-and-icon.md).

## Show what happens

What `startPwa()` gives is a store of Svelte as it is. It does nothing while the server draws the page. Put the component into `+layout.svelte`:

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

Without a network, a static app shows `200.html` where you set it as `fallback` of the adapter. With a server, make a `static/offline.html`.
