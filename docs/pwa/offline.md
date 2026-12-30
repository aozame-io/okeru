# Offline

## What is there without doing anything

- **Every file of the build** is kept on the first visit. The app opens from the device from then on, also
  when there is a network, and [looks for a new version](updates.md) afterwards
- **A file of more than 5 MB** is kept when it is first used, so that not everyone downloads it. If your app
  does not work without it, [say so](big-files.md)
- **For any other address**, the first of these that is there is shown: `offline.html`, then `200.html`
  (SvelteKit and Nuxt write it), `__spa-fallback.html` (React Router), `_shell.html` (TanStack Start), then `index.html` where it is the only page, as in a single-page app

Where a server draws the pages, make an `offline.html` in the folder of files that are served as they are
(`public`, or `static` in SvelteKit). Another name is `okeru({ offline: 'page.html' })`.

What an API answers, pages of a server, and files of other sites are **not** kept until you say so.

## Choose the page by address

An address such as `/boards/7` often has no file of its own. Say which page of the build opens there:

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default {
  plugins: [
    okeru({
      pages: { '/boards/*': 'index.html' },
      offline: { '/settings/*': 'settings/index.html' },
    }),
  ],
};
```

- **`pages`** opens the page from the device at once, with or without a network. The server is not asked, so
  use it for addresses the page draws by itself, and not where the server decides who may see what
- **`offline`** asks the server first, and shows the page only without a network. Addresses that fit none of
  them get `offline.html` and so on, as above. `'/*'` names another page for those

The first that fits is taken, and `*` stands for anything, also for more than one folder. A file of the build at the
address always comes first. In the page, begin the addresses of scripts, styles and pictures with `/`: at `/boards/7`,
`./app.js` would be `/boards/app.js`.

A page inside an `<iframe>` is chosen in the same way, so a frame can have a page of its own for when there is no network.

## Leave addresses alone

`ignore: ['/api/*']` keeps the service worker out of everything at these addresses: pages, pictures, videos,
downloads, and what is sent. The browser asks the server as if there were no service worker, and shows its own error
without a network.

You rarely need it. What a page asks for with `fetch('/api/…')` goes past okeru already, unless you named the address in
[`keep`](api-answers.md) or [`resend`](sending.md). It is for links to sign in, downloads and videos that a server
makes. `ignore` goes before `pages`, `keep`, `resend` and `visited`.

## Keep more

| What                                                            | Page                                     |
| --------------------------------------------------------------- | ---------------------------------------- |
| a file of more than 5 MB the app needs, from the first visit on | [Big files the app needs](big-files.md)  |
| what an API or another site answers                             | [Cache API responses](api-answers.md)    |
| pages that a server draws                                       | [Server-rendered pages](server-pages.md) |
| what people send while there is no network                      | [Sending later](sending.md)              |

## On the command line

Next.js, Astro and hono use the command in place of the plugin. It takes the same things:

```sh
okeru --keep '/api/articles/*=network-first' --visited '/articles/*'
okeru --pages '/boards/*=index.html' --offline '/settings/*=settings/index.html' --ignore '/api/*'
```

A big wasm is `okeru --needs '/*.wasm'`. The command line does not have `days`, `entries` and the like. Write those into [okeru.config.ts](api/options.md#more-than-the-command-line-can-say).
