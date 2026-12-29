# Offline

## What is there without doing anything

- **Every file of the build** is kept on the first visit. The app opens from the device from then on, also
  when there is a network, and [looks for a new version](updates.md) afterwards
- **A file of more than 5 MB** is kept when it is first used, so that not everyone downloads it. If your app
  does not work without it, [say so](big-files.md)
- **For any other address**, the first of these that is there is shown: `offline.html`, then `200.html`
  (SvelteKit and Nuxt write it), then `index.html` where it is the only page, as in a single-page app

Where a server draws the pages, make an `offline.html` in the folder of files that are served as they are
(`public`, or `static` in SvelteKit). Another name is `okeru({ offline: 'page.html' })`.

What an API answers, pages of a server, and files of other sites are **not** kept until you say so.

## Keep more

| What                                                            | Page                                       |
| --------------------------------------------------------------- | ------------------------------------------ |
| a file of more than 5 MB the app needs, from the first visit on | [Big files the app needs](big-files.md)    |
| what an API or another site answers                             | [Answers of an API](api-answers.md)        |
| pages that a server draws                                       | [Pages your server draws](server-pages.md) |
| what people send while there is no network                      | [Sending later](sending.md)                |

## On the command line

Next.js, Astro and hono use the command in place of the plugin. It takes the same things:

```sh
okeru --keep '/api/articles/*=network-first' --visited '/articles/*'
```

A big wasm is `okeru --needs '/*.wasm'`. `days`, `entries` and the like need [a script of your own](api/options.md#more-than-the-command-line-can-say).
