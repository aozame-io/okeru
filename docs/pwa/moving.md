# Move from another library

For an app that uses vite-plugin-pwa or next-pwa and is published already. People who have been there still
have the old service worker and its caches, and this page is mostly about them.

> [!CAUTION]
> The new service worker has to be at **the same address** as the old one, which is `/sw.js` unless you changed
> it. At another address, people who have been there **go on seeing the old app for good**, and nothing tells you.
> If you changed the name or the `scope`, read [that part](#the-name-or-the-scope-was-changed) before you publish.

## What people see

This is what happened when the old app was replaced at the same address:

- **The first time they open it**, they see the old app once more where the old worker keeps the pages, as
  vite-plugin-pwa does. The new one arrives meanwhile, and is there from the next load on. With next-pwa a
  page comes from the server first, so it is new at once
- **A page that is open** while the new one arrives still runs the old code. With `registerType: 'autoUpdate'` and
  `virtual:pwa-register` that code reloads the page, and what was typed is lost. Otherwise it stays, and a
  part of it that is loaded late may be missing until it is reloaded
- **With `registerType: 'prompt'`**, the old app does not show its message this time
- **The old caches stay** on the device until you [remove them](#remove-the-old-caches)

The first two are up to the old code, and okeru cannot change them. From the next version on, an open page
[keeps its files and is not reloaded](updates.md).

All of it was tried in Chromium. In Firefox, and in WebKit, the engine of Safari, the first point was the same, a
page without `virtual:pwa-register` stayed open as it was, and the code below removed the old caches. The rest was
not tried there, and neither was Safari itself or an iPhone.

## From vite-plugin-pwa

Compared with version 2.0.0.

```sh
bun remove vite-plugin-pwa workbox-window
bun add -d @okeru/pwa@alpha
```

In `vite.config.ts`, `okeru()` takes the place of `VitePWA()`:

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default {
  plugins: [
    okeru({
      manifest: { name: 'Tea Timer', theme_color: '#00aa77' },
      keep: { '/api/articles/*': 'network-first' },
    }),
  ],
};
```

| In `VitePWA()`                          | In okeru                                                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `manifest`                              | `manifest`, as it is. Leave `icons` out to have them [made of one picture](name-and-icon.md#the-icon)                                                  |
| `filename`                              | [`worker`](#the-name-or-the-scope-was-changed), with the same name                                                                                     |
| `registerType`, `injectRegister`        | nothing. An open page is reloaded only when [`reload`](updates.md#a-screen-nobody-reloads) says so, or at the limit [`within`](updates.md#set-a-limit) |
| `workbox.globPatterns`                  | nothing. Every file of the build is kept, also pictures and fonts. `leaveOut` takes some away                                                          |
| `workbox.maximumFileSizeToCacheInBytes` | [`needs`](big-files.md)                                                                                                                                |
| `workbox.navigateFallback`              | [`offline`](offline.md), found by itself in a single-page app. [`pages`](offline.md#choose-the-page-by-address) also with a network                    |
| `workbox.navigateFallbackDenylist`      | [`ignore`](offline.md#leave-addresses-alone)                                                                                                           |
| `workbox.runtimeCaching`                | [`keep`](api-answers.md)                                                                                                                               |
| `strategies: 'injectManifest'`          | [`addToWorker`](worker-code.md), for what okeru lacks                                                                                                  |
| `pwaAssets`                             | [`icon`](name-and-icon.md#the-icon)                                                                                                                    |

In the page, `startPwa()` takes the place of `registerSW()` and `useRegisterSW()`. `needRefresh` is `ready`, and
`updateServiceWorker()` is `update()`: [Updates](updates.md) has the button. Take `vite-plugin-pwa/client` out of
`tsconfig.json` too.

> [!IMPORTANT]
> In a single-page app, open an address such as `/settings` in a private window. vite-plugin-pwa answers it from
> the device, even where the host does not know it. okeru asks the server while there is a network, so the
> host has to answer every address of the app with `index.html`. `pages: { '/*': 'index.html' }` opens them from the device
> as before, but the first visit still needs the host.

## From next-pwa

Compared with next-pwa 5.6.0 and @ducanh2912/next-pwa 10.2.9. Both work inside webpack. Next.js 16 builds with
Turbopack unless told to use webpack, and okeru works with either, since it runs after the build.

1. Remove the package, and take `withPWA()` out of `next.config.js`. If you build with webpack only because of it,
   go back to Turbopack
2. Delete what it wrote into `public`: `sw.js`, `workbox-*.js`, `worker-*.js`, `swe-worker-*.js` and `fallback-*.js`. They are
   often in `.gitignore`, and still on your computer. okeru would keep them on every device
3. Add okeru as in [Next.js](frameworks/nextjs.md), with `startPwa()` in the
   layout. In `.gitignore`, only `public/sw.js` is needed
4. Have the manifest in `public`. If it is made by `app/manifest.ts`, move what it says to
   `public/manifest.webmanifest`. okeru does not see the other one, and its own would take its place

By default, next-pwa keeps pages that were seen and answers of `/api/`. okeru keeps **neither** until you say so:

| In next-pwa                                    | In okeru                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| pages that were seen, `cacheOnFrontEndNav`     | [`--visited '/articles/*'`](server-pages.md)                         |
| answers of `/api/`, `runtimeCaching`           | [`--keep '/api/articles/*=network-first'`](api-answers.md)           |
| the page `_offline` or `~offline`, `fallbacks` | [`public/offline.html`](offline.md), a file of its own               |
| `sw`                                           | [`--worker`](#the-name-or-the-scope-was-changed), with the same name |
| `reloadOnOnline`                               | nothing. It reloads a page someone is typing in                      |
| a `worker` folder, `customWorkerSrc`           | [`--add-to-worker`](worker-code.md)                                  |
| `disable` while developing                     | `okeru clean`, before the development server                         |

Before you write `--visited` or `--keep` in an app where people sign in, read [Signing in](signing-in.md).

## Remove the old caches

okeru leaves caches it did not make alone. The old ones take up space, and may hold answers about a person
that `forget()` does not remove. Put this beside `startPwa()`:

```ts
// Workbox, and the names next-pwa uses. Add your own names, those in `cacheName`
const OLD =
  /^(?:workbox-|google-fonts-|static-|next-|pages|start-url$|apis$|others$|cross-origin$)/u;

async function dropOldCaches(): Promise<void> {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => OLD.test(name)).map((name) => caches.delete(name)));
}

if ('caches' in globalThis) void dropOldCaches();
```

- Look at the names first, in the developer tools of Chrome at **Application → Cache storage**
- Caches belong to the whole site. If another app on it uses Workbox, name only the caches of this one
- Leave it there for as long as people may come back who have not been there since

> [!WARNING]
> Requests that wait in a queue of `workbox-background-sync` are not sent any more, and okeru does not take them over.
> If your app has such a queue, let people send what is in it before you move.

## The name or the scope was changed

**Only the name** (`filename` or `sw`): give okeru the same one, in the build and in the page.

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru({ worker: 'service-worker.js' })] };
```

```ts
import { startPwa } from '@okeru/pwa';

startPwa({ worker: '/service-worker.js' });
```

**The `scope` too**, to something else than the folder of the app: okeru cannot take over that worker, and people
keep the old app. Have the old address clean up, and give okeru another name:

1. Copy `node_modules/@okeru/pwa/dist/cleanup-sw.js` into `public`, under the name of the old service worker
2. Give okeru a name that was never used, such as `okeru-sw.js`, in the two places above

This reloads the pages that are open, once. Leave the file there for as long as people may come back who have not
been there since.

## Before you publish

- **Keep `id` and `start_url`** of the manifest as they were, or the browser takes it for another app. Without either,
  vite-plugin-pwa and okeru both use the folder of the app
- **Try it with the old app**: build the old version, serve it on `localhost`, and open it twice. Then serve the new
  build at the same address, and load it twice. The second time has to show the new one, and
  **Application → Service workers** has to list one worker
