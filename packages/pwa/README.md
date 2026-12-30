# @okeru/pwa

Makes a web app installable and usable offline, whatever it is built with. No dependencies.

okeru (置ける, "can be placed") finishes the folder of files your build wrote: it makes the web app
manifest and the icons from one picture, links them from every page, and writes a service worker.

**[Guide](https://aozame-io.github.io/okeru/pwa/)** · **[ガイド（日本語）](https://aozame-io.github.io/okeru/ja/pwa/)**

## Start

```sh
bun add -d @okeru/pwa@alpha
```

**1. Add a picture.** Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public` (`static` in SvelteKit).

**2. Finish the build.** With Vite (React, Preact, Vue, Svelte):

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

With Next.js, Astro, hono and others, run `okeru` after the build:

```json
{ "scripts": { "build": "next build && okeru" } }
```

[Add it to your framework](https://aozame-io.github.io/okeru/pwa/frameworks/) has the details, and the steps for Nuxt and SvelteKit.

**3. Start it in the page**, once, in code that runs in the browser:

```ts
import { startPwa } from '@okeru/pwa';

startPwa();
```

That is all: the app can be installed, and opens without a network. If it does not, `bunx okeru doctor` says why.

## Add what you need

- [Keep answers of an API and pages of a server](https://aozame-io.github.io/okeru/pwa/offline)
- [Say that a new version is here](https://aozame-io.github.io/okeru/pwa/updates). An open page is never reloaded by itself
- [A button to install](https://aozame-io.github.io/okeru/pwa/install-button), the name, the colours, and screens for iPhones
- [Send later](https://aozame-io.github.io/okeru/pwa/sending) what was sent without a network
- [Notifications](https://aozame-io.github.io/okeru/pwa/notifications)
- [Take what other apps share, and open files](https://aozame-io.github.io/okeru/pwa/sharing)
- [All options in one file](https://aozame-io.github.io/okeru/pwa/api/config), `okeru.config.ts` or `okeru.config.toml`, if you want one
- [Every option and function](https://aozame-io.github.io/okeru/pwa/api/)

> [!CAUTION]
> Do people sign in to your app? Read [Signing in](https://aozame-io.github.io/okeru/pwa/signing-in) before you keep anything but the
> files of the build. Personal data stays on the device otherwise.

[Sample apps](https://github.com/aozame-io/okeru/blob/main/examples/README.md) show it with Svelte, Vue, React, Astro and hono/jsx.

[What other libraries have](https://github.com/aozame-io/okeru/blob/main/docs/features.md) lists what is here, and what is left out and why.

## Tried with

Each of these is built and opened without a network in Chromium on every change: Vite with React, Preact,
Vue and Svelte, TanStack Router, hono (`hono/jsx`, and on a server), and React Router, TanStack Start,
Next.js, Astro, SvelteKit and Nuxt, each as files and on a server. So is an app that draws with a wasm of 7 MB in a web worker. The service worker is
tried in WebKit and Firefox too. Real iPhones have not been tried.
