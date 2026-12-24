# What other libraries have

Compared in December 2026 with vite-plugin-pwa 2.0.0, Workbox 7.4.1, Serwist 9.6.0,
@ducanh2912/next-pwa and @angular/service-worker 22.3.4.

## Here under another name

| There                                                          | Here                                                             |
| -------------------------------------------------------------- | ---------------------------------------------------------------- |
| Precaching, revisions, cleaning old caches                     | always on                                                        |
| `skipWaiting`, `clientsClaim`                                  | always on, and an open page still keeps the files of its version |
| `navigateFallback`, offline fallbacks of pages                 | `offline`                                                        |
| `cleanURLs`, `directoryIndex`, ignored URL parameters          | always on                                                        |
| `registerType: 'prompt'`, `workbox-window`, `useRegisterSW`    | `startPwa()`, a store that fits every framework                  |
| `injectRegister`                                               | added by itself when nothing calls `startPwa()`                  |
| Periodic looks for a new version                               | `every` of `startPwa()`                                          |
| `selfDestroying`, Angular's safety worker                      | `okeru/cleanup-sw.js`                                            |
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
| `maximumFileSizeToCacheInBytes`                                | large files are kept when they are first used                    |
| `@vite-pwa/assets-generator`, `pwaAssets`                      | `icon`, and `splash` for iPhones                                 |
| `useCredentials`, `injectThemeColor`                           | always on                                                        |
| Push and notification clicks (Angular)                         | `startPush()`, and the worker shows what arrives                 |
| `injectManifest`, `importScripts`, a custom worker             | `addToWorker`                                                    |

## Left out

| There                                          | Why                                                                        |
| ---------------------------------------------- | -------------------------------------------------------------------------- |
| `NetworkOnly`                                  | what no rule is for goes to the network                                    |
| `CacheOnly`                                    | nothing would ever fill it. The files of the build are kept already        |
| `registerType: 'autoUpdate'`, `reloadOnOnline` | they reload a page someone is typing in                                    |
| `workbox-google-analytics`                     | it is for the Google Analytics that was switched off in 2023               |
| `workbox-sw` from a CDN                        | the worker is one file without dependencies                                |
| A service worker in the development server     | it shows old files while you edit. Build, and look at the result           |
| `workbox-streams`, `workbox-recipes`           | for writing a worker by hand, which `addToWorker` still allows             |
| Hooks for each framework                       | `subscribe` and `get` fit them without one                                 |
| Badges on the icon                             | one line of the browser: `navigator.setAppBadge(3)`. A push can set it too |
| Sending pushes from the server                 | `web-push` and others do that, and it is no part of a page                 |
