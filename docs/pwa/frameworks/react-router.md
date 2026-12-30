# React Router

React Router is used in two ways: as a library in an app of Vite, and as a framework that builds the app (`react-router build`). okeru is the plugin of Vite in both.

First [install](../install.md) the package, and put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public`.

## As a library

Where you call `createBrowserRouter()` or use `<BrowserRouter>`, there is nothing special to do. Follow [React](react.md). Every address opens without a network.

## As a framework

Add the plugin after `reactRouter()`. In front of it, the build stops and says so.

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';
import { reactRouter } from '@react-router/dev/vite';

export default { plugins: [reactRouter(), okeru()] };
```

Link the manifest in the root route:

```tsx
// app/root.tsx
export const links = () => [
  { rel: 'manifest', href: '/manifest.webmanifest', crossOrigin: 'use-credentials' },
];
```

### Without a server

With `ssr: false`, publish `build/client`. Pages named in `prerender` are kept together with the data of their `loader`, so links between them work without a network too.

Other addresses, such as `/boards/7`, show the page that React Router writes for them. If you use `prerender` without `/` in it, that page is `index.html`, and you have to name it: `okeru({ offline: 'index.html' })`.

### With a server

Make a `public/offline.html`, which is shown for pages that were not kept. Name the pages that open again once they were seen in [`visited`](../server-pages.md).

A press on a link does not load a page. React Router asks the server for the data of the `loader` (`/articles/7.data`) and for the routes it does not know yet (`/__manifest`). For links to work without a network, keep these answers as well:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  pwa: {
    visited: ['/articles/*'],
    keep: { '/articles/*.data': 'network-first', '/__manifest': 'network-first' },
  },
});
```

Only what was opened with a link once is there. Of the page a person came in by, only the page itself is kept, and not the data a link to it needs.

> [!WARNING]
> Name only pages that are the same for everyone. For the others, read [Signing in](../signing-in.md).

This has been tried with `@react-router/serve`.

## Show what happens

Put `<PwaNotice />` into the root route or a layout. `startPwa()` does nothing on a server.

```tsx
// app/PwaNotice.tsx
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

Build, start the app (`bunx react-router-serve build/server/index.js` with a server), open the page, stop the server and reload. `react-router dev` never works offline.
