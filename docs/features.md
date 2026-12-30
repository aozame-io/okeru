# What other libraries have

Compared in December 2026 with vite-plugin-pwa 2.0.0, Workbox 7.4.1, Serwist 9.6.0,
@ducanh2912/next-pwa and @angular/service-worker 22.3.4.

[How to move](https://aozame-io.github.io/okeru/pwa/moving) from vite-plugin-pwa and next-pwa is in the guide.

## Here under another name

| There                                                          | Here                                                             |
| -------------------------------------------------------------- | ---------------------------------------------------------------- |
| Precaching, revisions, cleaning old caches                     | always on                                                        |
| `skipWaiting`, `clientsClaim`                                  | always on, and an open page still keeps the files of its version |
| `navigateFallback`, offline fallbacks of pages                 | `offline`, and `pages` for with a network too. Both by address   |
| `navigateFallbackDenylist`, `NetworkOnly`                      | `ignore`                                                         |
| `cleanURLs`, `directoryIndex`, ignored URL parameters          | always on                                                        |
| `registerType: 'prompt'`, `workbox-window`, `useRegisterSW`    | `startPwa()`, a store that fits every framework                  |
| `injectRegister`                                               | added by itself when nothing calls `startPwa()`                  |
| Periodic looks for a new version                               | `every` of `startPwa()`                                          |
| `selfDestroying`, Angular's safety worker                      | `@okeru/pwa/cleanup-sw.js`                                       |
| `runtimeCaching`, `workbox-strategies`, Angular's `dataGroups` | `keep`                                                           |
| `workbox-expiration`                                           | `days` and `entries` of `keep`                                   |
| `workbox-cacheable-response`                                   | only status 200, and not what `Cache-Control` forbids            |
| `networkTimeoutSeconds`                                        | `seconds` of `keep`                                              |
| `PrecacheFallbackPlugin`, fallbacks of images                  | `orElse` of `keep`                                               |
| `workbox-broadcast-update`                                     | `onChanged()`                                                    |
| `workbox-range-requests`                                       | always on                                                        |
| `workbox-background-sync`                                      | `resend` and `outbox()`                                          |
| Next.js pages kept once seen, `cacheOnFrontEndNav`             | `visited`, for every server                                      |
| Navigation preload                                             | on by itself when a server makes the first page                  |
| `maximumFileSizeToCacheInBytes`                                | kept when they are first used, or at once with `needs`           |
| `@vite-pwa/assets-generator`, `pwaAssets`                      | `icon`, and `splash` for iPhones                                 |
| `useCredentials`, `injectThemeColor`                           | always on                                                        |
| Push and notification clicks (Angular)                         | `startPush()`, and the worker shows what arrives                 |
| `injectManifest`, `importScripts`, a custom worker             | `addToWorker`                                                    |

## Left out

| There                                          | Why                                                                                                                         |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `CacheOnly`                                    | nothing would ever fill it. The files of the build are kept already                                                         |
| `registerType: 'autoUpdate'`, `reloadOnOnline` | they reload a page someone is typing in. `reload` of `startPwa()` asks the app first, and `within` says the time beforehand |
| `workbox-google-analytics`                     | it is for the Google Analytics that was switched off in 2023                                                                |
| `workbox-sw` from a CDN                        | the worker is one file without dependencies                                                                                 |
| A service worker in the development server     | it shows old files while you edit. Build, and look at the result                                                            |
| `workbox-streams`, `workbox-recipes`           | for writing a worker by hand, which `addToWorker` still allows                                                              |
| Hooks for each framework                       | `subscribe` and `get` fit them without one                                                                                  |
| Badges on the icon                             | one line of the browser: `navigator.setAppBadge(3)`. A push can set it too                                                  |

## Not in the others

| Here                             | Why                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `onReceived()`                   | taking a share needs a service worker, a place to keep it, and a page that asks for it                                          |
| `keepAwake()`                    | the browser drops the lock whenever the page is hidden, which is easily missed                                                  |
| `every()`                        | a timer stands still while the device sleeps, so the page shows what is old once it wakes                                       |
| `openedAsApp()`                  | an app whose window fills the screen looks like a tab, and an iPhone says it in its own way                                     |
| `toggleFullscreen()`             | Safari before 16.4 has other names, and does not say how it went                                                                |
| `storageState()`, `askPersist()` | what the browser lacks or refuses is `undefined`, and not an error                                                              |
| `createPush()`                   | sends notifications from any server, and forgets the devices that are gone. The others leave it to `web-push`, which needs Node |
| `okeru doctor`                   | finds what a build cannot see, such as a file the host does not serve                                                           |
| `way: 'browser'` of `startPwa()` | inside LINE or Instagram the app cannot be installed, and the steps for Safari do not work                                      |

Thought of and left out, because okeru would add nothing to the browser:

| What                                    | Instead                                                                                                                                |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| A share button                          | one line: `navigator.share({ url })`                                                                                                   |
| Shortcuts on a long press of the icon   | `shortcuts` in the manifest. The build warns when one is left out                                                                      |
| Links of a protocol                     | `protocol_handlers` in the manifest. The address is in the query of the page                                                           |
| A finished banner to install or update  | it would have to fit the look and the language of every app. `get()` says when to show it                                              |
| Stopping people from zooming            | one line of CSS, `* { touch-action: pan-x pan-y }`, for a screen on the wall. Elsewhere it shuts out people who cannot read small text |
| A tool to try the app without a network | stop the server of the finished build, or choose Offline in the developer tools                                                        |
