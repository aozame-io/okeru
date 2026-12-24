# okeru

Makes a web app installable and usable offline, whatever it is built with. No dependencies.

okeru (置ける, "can be placed") finishes the folder of files your build wrote: it checks the web app
manifest and the icons, links the manifest from every page, and writes a service worker.

> Nothing is published yet, and the names here may still change.

## Finish a build

```sh
okeru dist --offline index.html
```

With Vite, the plugin does the same at the end of the build:

```ts
import { okeru } from 'okeru/vite';

export default { plugins: [okeru({ offline: 'index.html' })] };
```

SvelteKit and Nuxt have servers that note the size of every file during the build, so okeru has to run
inside it. The command line stops at such a build instead of breaking it.

```js
// SvelteKit, vite.config.js: around the adapter
import node from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { okeru } from 'okeru/sveltekit';

export default { plugins: [sveltekit({ adapter: okeru(node(), { offline: 'offline.html' }) })] };
```

```ts
// Nuxt
export default defineNuxtConfig({ modules: [['okeru/nuxt', { offline: '200.html' }]] });
```

An Astro server is finished with the command line, on `dist/client`.

`offline` is the page shown without a network for an address that is not a file. A Next.js server
serves two folders, so the second one is named too. Copy `okeru/cleanup-sw.js` to `public/sw.js` before
`next build`:

```sh
okeru public --also _next/static=.next/static --offline offline.html
```

## In the page

```ts
import { startPwa } from 'okeru';

const pwa = startPwa();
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
Vite plugin clears it. Elsewhere, copy `okeru/cleanup-sw.js` to `public/sw.js`; finishing the build
writes over it in the output.
