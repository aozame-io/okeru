# TanStack

This is for TanStack Router and TanStack Start with React. okeru is the plugin of Vite in both. Solid and Vue have not been tried.

First [install](../install.md) the package, and put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public`.

## TanStack Router

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';

export default {
  plugins: [tanstackRouter({ target: 'react', autoCodeSplitting: true }), react(), okeru()],
};
```

Every address opens without a network, also the routes that are loaded late with `autoCodeSplitting`. The rest is as in [React](react.md).

## TanStack Start

Add the plugin after `tanstackStart()`. In front of it, the build stops and says so.

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';

export default { plugins: [tanstackStart(), react(), okeru()] };
```

Link the manifest in the root route, in `head`. Leave what else you have there, such as `component`:

```tsx
// src/routes/__root.tsx
import { createRootRoute } from '@tanstack/react-router';

export const Route = createRootRoute({
  head: () => ({
    links: [{ rel: 'manifest', href: '/manifest.webmanifest', crossOrigin: 'use-credentials' }],
  }),
});
```

### Without a server

Publish `dist/client`. Leave Nitro out: its server is built before TanStack Start writes these pages.

- **`prerender: { enabled: true }`** writes the pages as files, and all of them are kept
- **`spa: { enabled: true }`** writes one page, `_shell.html`, which okeru shows for every address without a network. Your host has to show it for every address too

Server functions need a server. Without one, only what runs in the browser works.

### With a server

This has been tried with `nitro()` of `nitro/vite`, started with `.output/server/index.mjs`, and without Nitro, with [srvx](https://srvx.h3.dev). There is nothing to set for either.

Make a `public/offline.html`, which is shown for pages that were not kept. Name the pages that open again once they were seen in [`visited`](../server-pages.md).

A press on a link does not load a page, and a `loader` that calls a server function asks the server for its data. For such links to work without a network, keep these answers as well:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  pwa: { visited: ['/articles/*'], keep: { '/_serverFn/*': 'network-first' } },
});
```

Only what was opened with a link once is there, and only server functions with the method `GET`, which is what they have when you name none.

> [!WARNING]
> This keeps the answers of **all** server functions of `GET`. Where one of them is about the person who is signed in, read [Signing in](../signing-in.md) first.

## Show what happens

Put `<PwaNotice />` into the root route. `startPwa()` does nothing on a server.

```tsx
// src/PwaNotice.tsx
import { startPwa } from '@okeru/pwa';
import { useSyncExternalStore } from 'react';

const pwa = startPwa();
const first = pwa.get();

export function PwaNotice() {
  const { online, ready, canInstall } = useSyncExternalStore(pwa.subscribe, pwa.get, () => first);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {canInstall && <button onClick={() => void pwa.install()}>Install</button>}
    </aside>
  );
}
```

## Try it

Build, start the app, open the page, stop the server and reload. `vite dev` never works offline.
