# Add it to your framework

Three steps for every framework: a picture, the build, and one call in the page. If you have no project yet,
start with [your first app](first-app.md), which also says how to get the package.
If the app uses vite-plugin-pwa or next-pwa, read [Move from another library](moving.md) too.

**The picture:** put a square `icon.png` of 1024x1024 beside `package.json`.

**The call**, once, in code that runs in the browser:

```ts
import { startPwa } from '@okeru/pwa';

startPwa();
```

**The build** is below. okeru finds the folder by itself, and stops with the reason when the app could not be
installed.

## Vite: React, Preact, Vue, Svelte

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

Keep the plugins that are there already, such as `react()`.

## Next.js, Astro, hono, and SvelteKit without a server

Run `okeru` after the build, and `okeru clean` before the development server, in `package.json`:

```json
{ "scripts": { "dev": "okeru clean && next dev", "build": "next build && okeru" } }
```

- `okeru clean` takes away the service worker that a build you tried on `localhost` left behind. It would go
  on showing the old app. The Vite plugin and the Nuxt module do this by themselves
- A Next.js server gets its service worker in `public`, so add `public/sw.js` to `.gitignore`
- In Next.js, call `startPwa()` in a component with `'use client'` that is in the layout
- Astro writes `offline.astro` to `offline/index.html`, which is not found by itself. Set
  `build: { format: 'file' }` in `astro.config.mjs`, or say `okeru --offline offline/index.html`
- For a folder that is not found by itself, name it: `okeru my-folder`

## SvelteKit on a server

It notes the size of every file during the build, so okeru runs inside it, around the adapter:

```js
import { okeru } from '@okeru/pwa/sveltekit';
// vite.config.js
import node from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

export default { plugins: [sveltekit({ adapter: okeru(node()) })] };
```

## Nuxt

```ts
// nuxt.config.ts
export default defineNuxtConfig({ modules: ['@okeru/pwa/nuxt'] });
```

Options go beside the name: `modules: [['@okeru/pwa/nuxt', { offline: 'page.html' }]]`.

## Where a server draws the pages

Make an `offline.html`, which is [shown without a network](offline.md), and put the manifest into the
[head of the pages](installing.md#pages-your-server-draws).
