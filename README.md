# okeru

Makes a web app installable and usable offline, whatever it is built with. No dependencies.

okeru (置ける, "can be placed") finishes the folder of files your build wrote: it makes the web app
manifest and the icons from one picture, links them from every page, and writes a service worker.

**[Guide](docs/guide/README.md)** · **[ガイド（日本語）](docs/ja/guide/README.md)**

> Nothing is published on npm yet, and the names here may still change.
> [How to try it until then](docs/guide/first-app.md#2-add-okeru).

## Start

**1. Add a picture.** Put a square `icon.png` of 1024x1024 beside `package.json`.

**2. Finish the build.** With Vite (React, Preact, Vue, Svelte):

```ts
// vite.config.ts
import { okeru } from '@okeru/okeru/vite';

export default { plugins: [okeru()] };
```

With Next.js, Astro, hono and others, run `okeru` after the build:

```json
{ "scripts": { "build": "next build && okeru" } }
```

[Add it to your framework](docs/guide/frameworks.md) has the details, and the steps for Nuxt and SvelteKit.

**3. Start it in the page**, once, in code that runs in the browser:

```ts
import { startPwa } from '@okeru/okeru';

startPwa();
```

That is all: the app can be installed, and opens without a network.

## Add what you need

- [Keep answers of an API and pages of a server](docs/guide/offline.md)
- [Say that a new version is here](docs/guide/updates.md). An open page is never reloaded by itself
- [A button to install](docs/guide/installing.md), the name, the colours, and screens for iPhones
- [Send later](docs/guide/sending.md) what was sent without a network
- [Notifications](docs/guide/notifications.md)
- [Take what other apps share, and open files](docs/guide/sharing.md)
- [Every option and function](docs/guide/reference.md)

> [!CAUTION]
> Do people sign in to your app? Read [Signing in](docs/guide/signing-in.md) before you keep anything but the
> files of the build. Personal data stays on the device otherwise.

[Sample apps](examples/README.md) show it with Svelte, Vue, React, Astro and hono/jsx.

[What other libraries have](docs/features.md) lists what is here, and what is left out and why.

## Tried with

Each of these is built and opened without a network in Chromium on every change: Vite with React, Preact,
Vue and Svelte, hono (`hono/jsx`, and on a server), and Next.js, Astro, SvelteKit and Nuxt, each as files
and on a server. So is an app that draws with a wasm of 7 MB in a web worker. The service worker is
tried in WebKit and Firefox too. Real iPhones have not been tried.
