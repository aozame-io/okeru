# okeru

Makes a web app installable and usable offline, whatever it is built with. No dependencies.

okeru (置ける, "can be placed") finishes the folder of files your build wrote: it checks the web app
manifest and the icons, links the manifest from every page, and writes a service worker.

> Nothing is published yet, and the names here may still change.

## Start

**1. Say what the app is.** Put a `manifest.webmanifest` and its icons in the folder of files that are
served as they are (`public`, or `static` in SvelteKit):

```json
{
  "name": "My app",
  "display": "standalone",
  "icons": [
    { "src": "icon-192.png", "sizes": "192x192" },
    { "src": "icon-512.png", "sizes": "512x512" }
  ]
}
```

okeru links it from every page the build wrote. Pages your server draws need the link from you:
`<link rel="manifest" href="/manifest.webmanifest">` in the head.

**2. Finish the build.** Find yours below. There is nothing to set: okeru finds the folder, and stops with
the reason when the app could not be installed.

**3. Start it in the page**, once, in code that runs in the browser:

```ts
import { startPwa } from 'okeru';

startPwa();
```

### Vite: React, Preact, Vue, Svelte

```ts
// vite.config.ts
import { okeru } from 'okeru/vite';

export default { plugins: [okeru()] };
```

### Next.js, Astro, hono, and SvelteKit without a server

Run `okeru` after the build, in `package.json`:

```json
{ "scripts": { "build": "next build && okeru" } }
```

- A Next.js server gets its service worker in `public`, so add `public/sw.js` to `.gitignore`
- For a folder that is not found by itself, name it: `okeru my-folder`

### SvelteKit on a server

It notes the size of every file during the build, so okeru runs inside it, around the adapter:

```js
// vite.config.js
import node from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { okeru } from 'okeru/sveltekit';

export default { plugins: [sveltekit({ adapter: okeru(node()) })] };
```

### Nuxt

```ts
// nuxt.config.ts
export default defineNuxtConfig({ modules: ['okeru/nuxt'] });
```

## What is shown without a network

Every file of the build is kept. For any other address, okeru shows the first of these that is there:

1. `offline.html`. Make one where a server draws the pages
2. `200.html`, which SvelteKit and Nuxt write for this
3. `index.html`, where it is the only page, as in a single-page app

Name another with `okeru({ offline: 'page.html' })`, or `--offline page.html`. `okeru --help` lists the
rest.

## In the page

```ts
import { startPwa } from 'okeru';

const pwa = startPwa(); // every call returns the same thing
pwa.get(); // { way: 'prompt' | 'ios' | 'mac' | undefined, installed, ready, online }
```

- `subscribe(listener)` calls the listener now and on every change. It is a Svelte store as it is, and
  fits `useSyncExternalStore` of React and hono/jsx
- `ready` says a newer version is here. `update()` reloads into it
- `install()` asks the person to install the app, where `way` is `'prompt'`
- `online` is what the browser says in `navigator.onLine`, which can be true without a working network

## How updates behave

A page keeps the files of the version it was opened with, for as long as it is open, also when several
newer versions arrive and when another tab moves on. Reloading brings the newest version. Pages your
server makes always come from the server.

## While developing

A build tried on `localhost` leaves its service worker behind, which goes on showing the old app. The
Vite plugin and the Nuxt module clear it. Elsewhere, clear it before the server starts:

```json
{ "scripts": { "dev": "okeru clean && next dev" } }
```

## Tried with

Each of these is built and opened without a network in Chromium on every change: Vite with React, Preact,
Vue and Svelte, hono (`hono/jsx`, and on a server), and Next.js, Astro, SvelteKit and Nuxt, each as files
and on a server. The service worker is tried in WebKit and Firefox too. Real iPhones have not been tried.
