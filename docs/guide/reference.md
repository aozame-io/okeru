# Options and functions

## Options of the build

All are optional. `okeru()` of `@okeru/okeru/vite`, `@okeru/okeru/sveltekit` (after the adapter), `finish()` and Nuxt take the
same ones. In Nuxt: `modules: [['@okeru/okeru/nuxt', { offline: 'page.html' }]]`.

| Option        | Command line                       | What it does                                                                          |
| ------------- | ---------------------------------- | ------------------------------------------------------------------------------------- |
| `icon`        | `--icon`                           | the picture [every icon](installing.md#the-icon) is made of                           |
| `manifest`    |                                    | the manifest, in place of the file                                                    |
| `splash`      | `--splash`                         | screens iPhones show while the app opens                                              |
| `offline`     | `--offline`                        | the page for [addresses that are not kept](offline.md)                                |
| `needs`       | `--needs '/*.wasm'`                | [big files](offline.md#big-files-the-app-needs) that are kept from the first visit on |
| `keep`        | `--keep '/api/*=network-first'`    | [answers](offline.md#answers-of-an-api) that are kept                                 |
| `visited`     | `--visited`, `--visited-signed-in` | [pages of a server](offline.md#pages-your-server-draws) kept once seen                |
| `resend`      | `--resend`                         | addresses that [send later](sending.md)                                               |
| `addToWorker` | `--add-to-worker`                  | [a script of yours](#code-of-your-own-in-the-service-worker)                          |
| `leaveOut`    |                                    | a function that says which files are not kept: `(path) => path.endsWith('.pdf')`      |
| `also`        | `--also _next/static=.next/static` | other folders that are served too                                                     |
| `base`        | `--base`                           | the address the folder is served at. Vite, Nuxt and SvelteKit say it themselves       |
| `worker`      | `--worker`                         | the name of the service worker (`sw.js`)                                              |

An entry of `keep` can say more than one word:

| In `keep`  | Left out | What it does                                                                           |
| ---------- | -------- | -------------------------------------------------------------------------------------- |
| `how`      |          | `'network-first'`, `'stale-while-revalidate'` or `'cache-first'`                       |
| `days`     | 30       | how old a copy may get                                                                 |
| `entries`  | 100      | how many stay                                                                          |
| `seconds`  | 5        | how long `network-first` waits for a slow network when there is a copy                 |
| `orElse`   |          | a file of the build that is given when there is neither a network nor a copy           |
| `signedIn` | `false`  | keeps also [what is for one person](signing-in.md). Call `forget()` when they sign out |

## More than the command line can say

Where you run `okeru` as a command, a script can take its place:

```js
// finish.mjs
import { finish } from '@okeru/okeru/finish';

const { warnings } = await finish('dist', {
  keep: { '/api/*': { how: 'network-first', days: 7 } },
});
for (const warning of warnings) console.warn(warning);
```

```json
{ "scripts": { "build": "astro build && node finish.mjs" } }
```

The script does not look for the folder by itself. For a Next.js server it is
`finish('public', { also: { '_next/static': '.next/static' } })`.

## In the page

All of these come from `@okeru/okeru`, and do nothing while a server draws the page.

`startPwa({ every, worker })` starts the service worker. Every call returns the same thing. If you changed
the name with the option `worker`, say its address here too, such as `startPwa({ worker: '/worker.js' })`. Never change
that name after you published: people who have been there keep the old one.

| Of `startPwa()`       | What it is                                                                  |
| --------------------- | --------------------------------------------------------------------------- |
| `get()`               | `{ way, installed, ready, online, copied }`                                 |
| `subscribe(listener)` | calls the listener now and on every change, and returns the way to stop     |
| `install()`           | asks the person to [install](installing.md) the app. Gives whether they did |
| `update()`            | reloads into the [new version](updates.md)                                  |
| `forget()`            | removes what is kept [about a person](signing-in.md)                        |

`online` is what the browser says in `navigator.onLine`, which can be `true` without a working network.

| Function               | What it does                                                                                    |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| `outbox()`             | [what waits to be sent](sending.md#show-what-waits): `get`, `subscribe`, `read`, `send`, `drop` |
| `onChanged(listener)`  | tells that a kept answer [has changed](offline.md#answers-of-an-api)                            |
| `onReceived(listener)` | gives [what other apps share](sharing.md), and opened files                                     |
| `canPush()`            | whether this browser can get [notifications](notifications.md)                                  |
| `startPush(publicKey)` | asks for them, and gives what the server needs                                                  |
| `stopPush()`           | ends them                                                                                       |
| `keepAwake()`          | keeps the screen on                                                                             |

## Keeping the screen on

For a timer, a recipe, a score:

```ts
import { keepAwake } from '@okeru/okeru';

const stop = keepAwake();
setTimeout(stop, 10 * 60_000);
```

The browser lets go of the screen whenever the page is hidden. `keepAwake()` asks again when it is back, until
you call what it returned. With a low battery the browser may refuse, and nothing happens.

## Code of your own in the service worker

`addToWorker: 'my-worker.js'` puts a script into the service worker. It is plain JavaScript in one file,
without `import`. Its listeners come first, so a `fetch` it answers does not reach okeru:

```js
// my-worker.js
addEventListener('fetch', (event) => {
  if (new URL(event.request.url).pathname === '/hello.txt') {
    event.respondWith(new Response('hello'));
  }
});
```
