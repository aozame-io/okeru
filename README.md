# okeru

Makes a web app installable and usable offline, whatever it is built with. No dependencies.

okeru (置ける, "can be placed") finishes the folder of files your build wrote: it makes the web app
manifest and the icons from one picture, links them from every page, and writes a service worker.

> Nothing is published yet, and the names here may still change.

## Start

**1. Add a picture.** Put a square `icon.png` of 1024x1024 beside `package.json`. okeru makes the icons and
the manifest from it. The name of the app is the title of `index.html`, or the name in `package.json`.

To say more, put a `manifest.webmanifest` in the folder of files that are served as they are (`public`, or
`static` in SvelteKit). What you leave out is filled in:

```json
{ "name": "Tea Timer", "theme_color": "#00aa77", "background_color": "#ffffff" }
```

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

Every file of the build is kept on the first visit. One of more than 5 MB is kept when it is first used, so
that not everyone downloads it. A video that is only played is not kept, because the browser asks for it in
parts. `fetch('/movie.mp4')` in the page keeps it ahead of time.

For any other address, okeru shows the first of these that is there:

1. `offline.html`. Make one where a server draws the pages
2. `200.html`, which SvelteKit and Nuxt write for this
3. `index.html`, where it is the only page, as in a single-page app

Name another with `okeru({ offline: 'page.html' })`, or `--offline page.html`. `okeru --help` lists the
rest.

### Pages your server draws

They come from the server, and without a network `offline.html` is shown. Name the pages that open again
once they were seen:

```ts
okeru({ visited: ['/articles/*', { path: '/mypage/*', signedIn: true }] });
```

On the command line that is `--visited '/articles/*' --visited-signed-in '/mypage/*'`. The newest 50 pages
stay, for up to 30 days.

- Write `signedIn` for a page that is for one person only, and call `forget()` of `startPwa()` when they
  sign out. It removes every copy
- Without `signedIn`, a page is not kept when the server marks it `Cache-Control: private` or
  `Vary: Cookie`. **okeru cannot see that a page is personal when the server does not mark it**, so such a
  page would stay on the device after the person signed out
- A page marked `no-store` is never kept. Next.js marks pages so that it draws for each request

## Icons and the manifest

From the one picture come the icons for Android and desktops, a maskable one with the drawing inside the
part that is never cut away, `apple-touch-icon.png` and `favicon.ico`. With Vite, Nuxt and SvelteKit on a
server, the options can say the same as the files:

```ts
okeru({ icon: 'art/logo.png', manifest: { name: 'Tea Timer', theme_color: '#0a7' } });
```

- `background_color` is put behind a picture with clear parts, where a phone wants a full square
- `icon.svg`, JPEG and WebP work where [sharp](https://sharp.pixelplumbing.com) is installed
- Icons and files you made yourself stay as they are, and only what is missing is added
- `splash: true` (`--splash`) makes the screens iPhones and iPads show while the app opens, and
  `splash: { dark: '#000' }` a second set for dark mode. The links add about 6 KB to every page for a set
- An icon gets a new name when the picture changes, which is what makes Chrome offer the new one to
  people who have installed the app

The build stops when a mistake keeps the app from being installed, such as an icon that is missing or
has another size than the manifest says. It warns about what a browser would silently leave out:
screenshots, shortcuts, `share_target`, `file_handlers` and `protocol_handlers`.

Pages in the folder get their tags on their own, and so do all pages of Nuxt. Where another server draws
the pages, write this in their head. The other icons are found by their names:

```html
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
```

SvelteKit stops at a link to a file that is not there yet, so there the `manifest.webmanifest` in `static`
is needed, if only with the name.

## In the page

```ts
import { startPwa } from 'okeru';

const pwa = startPwa(); // every call returns the same thing
pwa.get(); // { way, installed, ready, online, copied }
```

`way` is how the app is installed here:

| `way`       | What to show                                                                                |
| ----------- | ------------------------------------------------------------------------------------------- |
| `'prompt'`  | a button that calls `install()`                                                             |
| `'ios'`     | how to add it to the home screen from the share menu                                        |
| `'mac'`     | how to add it to the Dock from the File menu                                                |
| `'browser'` | to open the page in the real browser: it is inside another app, such as LINE, or a web view |
| `undefined` | nothing. It is installed already, or this browser cannot                                    |

- `subscribe(listener)` calls the listener now and on every change. It is a Svelte store as it is, and
  fits `useSyncExternalStore` of React and hono/jsx
- `ready` says a newer version is here. `update()` reloads into it
- `install()` asks the person to install the app, where `way` is `'prompt'`
- `online` is what the browser says in `navigator.onLine`, which can be true without a working network
- `copied` is the time (a `Date`) the shown page was copied, where it is a copy from an earlier visit
- `forget()` removes the copies of pages. Call it when the person signs out

## Answers of an API

Files of the build are there without a network. For anything else, say which addresses to keep, and how:

```ts
okeru({
  keep: {
    '/api/*': 'network-first',
    'https://images.example.com/*': { how: 'cache-first', days: 7, entries: 50 },
  },
});
```

Addresses start in the folder of the app, or are whole ones. `network-first` gives the copy when there is no network, or after 5 seconds. `stale-while-revalidate`
gives the copy at once and renews it; `onChanged(listener)` in the page tells when the new one differs.
`cache-first` asks once. Give an `<img>` of another site the attribute `crossorigin` if that site allows
it: otherwise the browser hides what came, so it is asked for again each time and counts as several
megabytes. Answers marked `no-store` are never kept, and those for one signed-in person only
with `signedIn: true`. Call `forget()` of `startPwa()` when a person signs out: it drops everything kept
about them, and what still waits to be sent. On the command line: `--keep '/api/*=network-first'`.

## Sending without a network

```ts
okeru({ resend: ['/api/messages'] });
```

A POST, PUT, PATCH or DELETE to such an address is stored when there is no network, and sent in order
when there is one. The page gets the status 202. `outbox()` lists what waits, and what the server
refused, to show it, send it again or drop it. Chromium sends also after the app was closed; Safari and
Firefox send when it is opened again.

An answer can get lost after the server did its work, so a request can arrive twice. Each one carries an
`Idempotency-Key`: have the server ignore a key it has seen. On another
site, its CORS answer has to allow that header.

## Notifications

```ts
import { startPush } from 'okeru';

button.onclick = async () => {
  const device = await startPush(publicVapidKey);
  if (device !== undefined)
    await fetch('/api/devices', { method: 'POST', body: JSON.stringify(device) });
};
```

The server sends the form of [Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/)
to every browser, with a library such as `web-push`:

```json
{ "web_push": 8030, "notification": { "title": "Hello", "body": "…", "navigate": "/inbox" } }
```

On an iPhone this works once the app is on the home screen.

## What other apps share, and files

An installed app can be in the share menu of the phone, and open files. Say so in the manifest:

```json
{
  "share_target": {
    "action": "/share",
    "method": "POST",
    "enctype": "multipart/form-data",
    "params": {
      "title": "title",
      "text": "text",
      "url": "url",
      "files": [{ "name": "files", "accept": ["image/*"] }]
    }
  },
  "file_handlers": [{ "action": "/open", "accept": { "text/markdown": [".md"] } }]
}
```

and take both in the pages they open, without a server:

```ts
import { onReceived } from 'okeru';

onReceived(async ({ how, title, text, url, files, handles }) => {
  await save(files);
});
```

- The service worker keeps what was shared until the listener is done, also without a network. When the
  listener throws, it comes again on the next visit, for up to a day. `forget()` drops it
- `how` is `'shared'` or `'opened'`. `handles` are there for opened files, to save into them
- Android puts a shared address into the text, so `url` is found there too
- It returns the way to stop, so `useEffect(() => onReceived(…), [])` is enough in React
- An app that does not call `onReceived()` gets the form at its server, as without okeru

Chromium does this: sharing on Android and desktops, files on desktops. Safari and Firefox do not offer
the app, and nothing happens there.

## Keeping the screen on

```ts
import { keepAwake } from 'okeru';

const stop = keepAwake(); // for a timer, a recipe, a score
```

The browser lets go of the screen whenever the page is hidden. `keepAwake()` asks again when it is back,
until `stop()`.

## Code of your own in the service worker

`addToWorker: 'my-worker.js'` puts a plain script into the service worker. Its listeners come first, so a
`fetch` it answers does not reach okeru.

[What other libraries have](docs/features.md) lists what is here, and what is left out and why.

## How updates behave

A page keeps the files of the version it was opened with, for as long as it is open, also when several
newer versions arrive and when another tab moves on. Reloading brings the newest version. Pages your
server draws always come from the server while there is a network.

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
