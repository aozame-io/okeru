# okeru

Makes a web app installable and usable offline, whatever it is built with. No dependencies.

okeru (置ける, "can be placed") finishes the folder of files your build wrote: it makes the web app
manifest and the icons from one picture, links them from every page, and writes a service worker.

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

## Icons and the manifest

Put a square `icon.png` of 1024x1024 beside `package.json`. That is all an app needs: from it come the
icons for Android and desktops, a maskable one with the drawing inside the part that is never cut away,
`apple-touch-icon.png` and `favicon.ico`. The name is the title of `index.html`, or the one in
`package.json`. Say more in `manifest`, or in a `manifest.webmanifest` among your static files:

```ts
okeru({
  offline: 'index.html',
  icon: 'art/logo.png',
  manifest: { name: 'Tea Timer', theme_color: '#0a7', background_color: '#fff' },
});
```

- `background_color` is put behind a picture with clear parts, where a phone wants a full square
- `icon.svg`, JPEG and WebP work where [sharp](https://sharp.pixelplumbing.com) is installed
- Icons and files you made yourself stay as they are, and only what is missing is added
- `splash: true` (`--splash`) makes the screens iPhones and iPads show while the app opens, and
  `splash: { dark: '#000' }` a second set for dark mode. It adds about 6 KB to every page
- An icon gets a new name when the picture changes, which is what makes Chrome offer the new one to
  people who have installed the app

The build stops when a mistake keeps the app from being installed, such as an icon that is missing or
has another size than the manifest says. It warns about what a browser would silently leave out:
screenshots, shortcuts, `share_target`, `file_handlers` and `protocol_handlers`.

Pages in the folder get their tags on their own, and so do all pages of Nuxt. Where another server makes
the pages, write this in their head. The other icons are found by their names:

```html
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
```

SvelteKit stops at a link to a file that is not there yet, so put a `manifest.webmanifest` with the name
of the app in `static`.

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
