# Options of the build

What you can say in [okeru.config.ts](config.md), to the plugin of Vite, to the module of Nuxt, around the adapter of SvelteKit, and to `finish()`. The [command line](cli.md) has nearly all of it.

## All of them

All are optional. `okeru()` of `@okeru/pwa/vite`, `@okeru/pwa/sveltekit` (after the adapter), `finish()` and Nuxt take the
same ones. In Nuxt: `modules: [['@okeru/pwa/nuxt', { offline: 'page.html' }]]`.

| Option        | Command line                       | What it does                                                                                                                  |
| ------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `icon`        | `--icon`                           | the picture [every icon](../name-and-icon.md#the-icon) is made of                                                             |
| `manifest`    |                                    | the manifest, in place of the file                                                                                            |
| `splash`      | `--splash`                         | screens iPhones show while the app opens                                                                                      |
| `offline`     | `--offline`                        | the page for [addresses that are not kept](../offline.md)                                                                     |
| `pages`       | `--pages '/boards/*=index.html'`   | the page that is shown [at addresses that are not files](../offline.md#choose-the-page-by-address), without asking the server |
| `ignore`      | `--ignore '/api/*'`                | addresses the service worker [leaves alone](../offline.md#leave-addresses-alone)                                              |
| `needs`       | `--needs '/*.wasm'`                | [big files](../big-files.md) that are kept from the first visit on                                                            |
| `keep`        | `--keep '/api/*=network-first'`    | [answers](../api-answers.md) that are kept                                                                                    |
| `visited`     | `--visited`, `--visited-signed-in` | [pages of a server](../server-pages.md) kept once seen                                                                        |
| `resend`      | `--resend`                         | addresses that [send later](../sending.md)                                                                                    |
| `addToWorker` | `--add-to-worker`                  | [a script of yours](../worker-code.md)                                                                                        |
| `leaveOut`    |                                    | a function that says which files are not kept: `(path) => path.endsWith('.pdf')`                                              |
| `also`        | `--also _next/static=.next/static` | other folders that are served too                                                                                             |
| `base`        | `--base`                           | the address the folder is served at. Vite, Nuxt and SvelteKit say it themselves                                               |
| `root`        |                                    | the folder of the app. The path of `icon` is counted from it                                                                  |
| `worker`      | `--worker`                         | the name of the service worker (`sw.js`)                                                                                      |

An entry of `keep` can say more than one word:

| In `keep`  | Left out | What it does                                                                              |
| ---------- | -------- | ----------------------------------------------------------------------------------------- |
| `how`      |          | `'network-first'`, `'stale-while-revalidate'` or `'cache-first'`                          |
| `days`     | 30       | how old a copy may get                                                                    |
| `entries`  | 100      | how many stay                                                                             |
| `seconds`  | 5        | how long `network-first` waits for a slow network when there is a copy                    |
| `orElse`   |          | a file of the build that is given when there is neither a network nor a copy              |
| `signedIn` | `false`  | keeps also [what is for one person](../signing-in.md). Call `forget()` when they sign out |

## Names you may know from elsewhere

| In Workbox and vite-plugin-pwa    | In okeru                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------- |
| precaching, `globPatterns`        | nothing to say: the files of the build are kept. `needs` for those of over 5 MB |
| `globIgnores`                     | `leaveOut`                                                                      |
| runtime caching, `runtimeCaching` | `keep` for answers, `visited` for pages                                         |
| `networkTimeoutSeconds`           | `seconds` of `keep`                                                             |
| `maxEntries`, `maxAgeSeconds`     | `entries` and `days` of `keep`                                                  |
| `navigateFallback`                | `pages` and `offline`                                                           |
| `navigateFallbackDenylist`        | `ignore`                                                                        |
| Background Sync                   | `resend`                                                                        |
| `importScripts`                   | `addToWorker`                                                                   |

If your app has one of these libraries already, read [Move from another library](../moving.md).

## More than the command line can say

Where you run `okeru` as a command, write the rest into [okeru.config.ts](config.md):

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  pwa: { keep: { '/api/*': { how: 'network-first', days: 7 } } },
});
```

If your build has to do more than that, a script can take the place of the command:

```js
// finish.mjs
import { finish } from '@okeru/pwa/finish';

const { warnings } = await finish('dist', {
  keep: { '/api/*': { how: 'network-first', days: 7 } },
});
for (const warning of warnings) console.warn(warning);
```

```json
{ "scripts": { "build": "astro build && bun finish.mjs" } }
```

The script does not look for the folder by itself. For a Next.js server it is
`finish('public', { also: { '_next/static': '.next/static' } })`.
