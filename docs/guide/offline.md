# Offline

## What is there without doing anything

- **Every file of the build** is kept on the first visit. The app opens from the device from then on, also
  when there is a network, and [looks for a new version](updates.md) afterwards
- **A file of more than 5 MB** is kept when it is first used, so that not everyone downloads it. If your app
  does not work without it, [say so](#big-files-the-app-needs)
- **For any other address**, the first of these that is there is shown: `offline.html`, then `200.html`
  (SvelteKit and Nuxt write it), then `index.html` where it is the only page, as in a single-page app

Where a server draws the pages, make an `offline.html` in the folder of files that are served as they are
(`public`, or `static` in SvelteKit). Another name is `okeru({ offline: 'page.html' })`.

What an API answers, pages of a server, and files of other sites are **not** kept until you say so.

## Big files the app needs

An app made of a big wasm, such as a drawing or video editor, names it in `needs`:

```ts
// vite.config.ts
import { okeru } from '@okeru/okeru/vite';

export default { plugins: [okeru({ needs: ['/*.wasm'] })] };
```

The build now waits for these files like for all the others, however big they are. `*` stands for anything, and
`/` is the folder of the app, so `/*.wasm` is every wasm in it. The build stops when no file fits.

Without `needs`, a file of more than 5 MB is there offline only after a page has used it. That is not enough for
a file the app cannot start without:

- **After an update**, the new wasm is another file. Someone who goes offline before using it once has the new
  app without its wasm
- What a **web worker** loads on the very first visit is not noticed, and is kept from the second visit on

Leave out what only some people use, such as a converter behind a button. Everyone would download it, and again
with every version that changes it.

A video that is only played is not kept, because the browser asks for it in parts. `fetch('/movie.mp4')` in the
page keeps it ahead of time.

## Answers of an API

```ts
// vite.config.ts
import { okeru } from '@okeru/okeru/vite';

export default {
  plugins: [
    okeru({
      keep: {
        '/api/articles/*': 'network-first',
        'https://images.example.com/*': { how: 'cache-first', days: 7, entries: 50 },
      },
    }),
  ],
};
```

| Word                     | What happens                                                            | For                              |
| ------------------------ | ----------------------------------------------------------------------- | -------------------------------- |
| `network-first`          | asks the network, and gives the copy without one or after 5 seconds     | most answers of an API           |
| `stale-while-revalidate` | gives the copy at once, and renews it for the next time                 | what may be a little old         |
| `cache-first`            | asks once, and then gives the copy for 30 days, or the `days` you wrote | what never changes at an address |

With `stale-while-revalidate`, the page can hear that the new answer is another one:

```ts
import { onChanged } from '@okeru/okeru';

onChanged((url) => {
  console.log(`${url} has changed. Load it again to show it`);
});
```

> [!WARNING]
> In an app where people sign in, a kept answer can be about one person, and okeru cannot always see that.
> Read [Signing in](signing-in.md) before you write `keep`.

Good to know:

- What the page asked for **before the service worker had started** is not kept. On the very first visit that
  is nearly everything, so the answers are there from the second visit on
- Only answers with status 200 are kept, and never those marked `Cache-Control: no-store`
- Give an `<img>` of another site the attribute `crossorigin`, if that site allows it. The browser hides the
  answer otherwise, so it is asked for again each time and counts as several megabytes

## Pages your server draws

Name the pages that open again once they were seen. The newest 50 stay, for up to 30 days:

```ts
// vite.config.ts
import { okeru } from '@okeru/okeru/vite';

export default { plugins: [okeru({ visited: ['/articles/*'] })] };
```

With a network, these pages always come from the server. Without one, `copied` says how old the shown copy is:

```ts
import { startPwa } from '@okeru/okeru';

startPwa().subscribe(({ copied }) => {
  if (copied !== undefined) console.log(`A copy from ${copied.toLocaleString()}`);
});
```

> [!WARNING]
> Name only pages that are the same for everyone. For the others, read [Signing in](signing-in.md).

A page marked `no-store` is never kept. Next.js marks the pages it draws for each request that way, so
those do not open without a network.

## On the command line

Next.js, Astro and hono use the command in place of the plugin. It takes the same things:

```sh
okeru --keep '/api/articles/*=network-first' --visited '/articles/*'
```

A big wasm is `okeru --needs '/*.wasm'`. `days`, `entries` and the like need [a script of your own](reference.md#more-than-the-command-line-can-say).
