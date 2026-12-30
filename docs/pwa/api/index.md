# API

| Page                               | What is there                                                    |
| ---------------------------------- | ---------------------------------------------------------------- |
| [Options of the build](options.md) | everything you can say to the plugin, the module and the command |
| [okeru.config.ts](config.md)       | the options in a file of their own                               |
| [Command line](cli.md)             | `okeru`, and `clean`, `doctor`, `push`, `push-key` and `wasm`    |
| [In the page](page.md)             | `startPwa()` and the other functions for the browser             |

## Entry points of the package

| Import                     | What it has                                                                                              |
| -------------------------- | -------------------------------------------------------------------------------------------------------- |
| `@okeru/pwa`               | what runs [in the page](page.md)                                                                         |
| `@okeru/pwa/vite`          | `okeru()`, the plugin of Vite                                                                            |
| `@okeru/pwa/hono`          | `okeru()`, the middleware for a server ([hono](../frameworks/hono.md#on-a-server))                       |
| `@okeru/pwa/push`          | `createPush()`, which sends [notifications](../notifications.md#3-the-server) from a server              |
| `@okeru/pwa/sveltekit`     | `okeru()`, which goes around an adapter ([SvelteKit](../frameworks/sveltekit.md))                        |
| `@okeru/pwa/nuxt`          | the module of [Nuxt](../frameworks/nuxt.md)                                                              |
| `@okeru/pwa/config`        | `defineConfig()`, for [okeru.config.ts](config.md)                                                       |
| `@okeru/pwa/finish`        | `finish()`, for a script of yours                                                                        |
| `@okeru/pwa/cleanup-sw.js` | a service worker that [removes okeru](../troubleshooting.md#take-okeru-out-again) from people's browsers |

Every entry point has its types.

## `finish(folder, options)`

It does what the command does, and takes the same [options](options.md). It gives what it did:

```js
// finish.mjs
import { finish } from '@okeru/pwa/finish';

const { files, bytes, offline, warnings } = await finish('dist', { needs: ['/*.wasm'] });
for (const warning of warnings) console.warn(warning);
console.log(`${files} files, ${bytes} bytes. Without a network: ${offline}`);
```

| Of the result | What it is                                                                    |
| ------------- | ----------------------------------------------------------------------------- |
| `files`       | how many files are kept                                                       |
| `bytes`       | their size                                                                    |
| `id`          | the name of this version. Another content has another one                     |
| `offline`     | the page shown for addresses that are not kept, or `undefined`                |
| `warnings`    | what a browser would silently leave out. Show them, `finish()` prints nothing |

It throws when a mistake keeps the app from being installed.
