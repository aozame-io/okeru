# Troubleshooting

Look in two places first: at what the **build** says (every line of okeru starts with `okeru:`), and in the
developer tools of Chrome at **Application → Service workers** and the console. Then let `okeru doctor` look.

## The build stops

| It says                                                | Do this                                                                                                                                                                 |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `there are no icons`                                   | put `icon.svg` or a square `icon.png` of 1024x1024 into `public` (`static` in SvelteKit)                                                                                |
| `there is no folder …`                                 | the folder or the command is written wrong, or the app is not built yet                                                                                                 |
| `there is no built app here`                           | build first, or name the folder: `okeru my-folder`                                                                                                                      |
| `say which folder to finish`                           | there is more than one, perhaps an old one. Name it, or delete the old one                                                                                              |
| `the server for … is built already`                    | use `@okeru/pwa/nuxt`, `@okeru/pwa/sveltekit` or, with Nitro in Vite, `@okeru/pwa/vite` in place of the command, as [the page of frameworks](frameworks/index.md) shows |
| `the icon … is 180x180, but the manifest says 192x192` | write the real size, or leave `icons` out and let okeru make them                                                                                                       |

## Nothing is there without a network

1. **Is it HTTPS or `localhost`?** Service workers run nowhere else, so not at `http://192.168…`
2. **Is it a build?** `bun run dev` never works offline
3. **Did the first visit finish?** Every file has to arrive before the app works offline
4. **Does the console say `a version was not kept`?** A file did not come. The console of the service worker
   (the link beside `sw.js` in the developer tools) names it. Often the host does not serve one of the files,
   or `sw.js` was uploaded without the others
5. **Did you reload with Shift?** That goes past the service worker. Reload once more without it
6. **Is only a big file missing, such as a wasm?** Files of more than 5 MB are kept once they were used. Name it
   in [`needs`](big-files.md)

## I still see the old version

- **Right after publishing**, the first load shows the old one and the second the new one. That is how it is
  meant: [Updates](updates.md)
- **It stays old**: look at `https://your-app/sw.js` in the browser. If it is the old file, the host or a CDN
  holds on to it. Have `sw.js` served with `Cache-Control: no-cache`
- **It stays old since you moved to okeru** from another library: the service worker has another address than the
  old one. [Move from another library](moving.md#the-name-or-the-scope-was-changed)
- **In development**: a build you tried on the same `localhost` address left its service worker behind. Vite
  and Nuxt clear it. Elsewhere, run `okeru clean` before the server starts

## The install button does not appear

[`canInstall`](install-button.md) is `false` when the app is installed already, and in a browser that installs nothing, such as Firefox on a computer. Chrome and Edge offer it a moment after the page has opened, and wait for a while after a “no”.

## An answer or a page is not kept

- The first visit does not count: what was asked for before the service worker had started is not kept
- The server sends `no-store`. Next.js does for pages it draws for each request
- It is marked as personal, and `signedIn` is not set: [Signing in](signing-in.md)
- The status is not 200, or the address in `keep` or `visited` does not fit. `*` stands for anything, and what
  comes after `?` is not compared

## Someone sees the data of another person

Call `forget()` when a person signs out, and mark personal answers on the server:
[Signing in](signing-in.md). This also happens without `signedIn` anywhere, so do not look only for that word.

## Things wait and are not sent

The server answers the first one with 401 or 5xx, and the others wait behind it. Look at the answer in the
network tab. With a token in `Authorization`, it is the old token: [Sending later](sending.md#when-it-is-sent).

## Something arrived twice

The server does not look at the `Idempotency-Key`:
[Sending later](sending.md#the-same-thing-can-arrive-twice).

## No notification comes

- With `web-push` or a service: the message has another form. `web_push: 8030`, `title` and `navigate` have to be there
- The person said no. `Notification.permission` is `'denied'`, and only they can change it, in the settings of
  the browser
- The server uses other keys than the ones the device signed up with
- While developing without Vite, `okeru clean` did not run before the server started
- On an iPhone, the app is not on the home screen

## The app is not in the share menu

It has to be installed, and in a Chromium browser. An app that was installed before you added `share_target`
gets it only after the browser has looked at the manifest again. Installing it anew is quicker.

## Start over

In the developer tools of Chrome: **Application → Storage → Clear site data**. It removes the service worker
and everything kept, including what the app itself stored.

## Take okeru out again

> [!CAUTION]
> Deleting `sw.js` is not enough. People who have been there keep the service worker, and **go on seeing the
> last version for good**.

Take okeru out of the build, and have a `sw.js` that cleans up take its place. After the build:

```sh
okeru clean dist
```

`dist` is the folder you upload. It removes the service worker and everything okeru kept, also what still
waits to be sent, and reloads the open pages. Leave it there for as long as people may come back who have not
been there since.
