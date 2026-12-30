# Next.js

okeru runs after `next build`, so it works with Turbopack and with webpack. It finds out by itself whether you export files (`output: 'export'`) or run a server.

## Set up

[Install](../install.md) the package. Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public`, and add `okeru` to the scripts:

```json
{ "scripts": { "dev": "okeru clean && next dev", "build": "next build && okeru" } }
```

- `okeru clean` clears the service worker that a build you tried on `localhost` left behind. Without it, you would go on seeing the old app
- With a server, the service worker is written into `public`. Add `public/sw.js` to `.gitignore`

## Show what happens

`startPwa()` belongs into a component for the browser (`'use client'`):

```jsx
// app/pwa-notice.jsx
'use client';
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
      {canInstall && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

Put it into the layout, where every page has it. The layout also names the manifest:

```jsx
// app/layout.jsx
import { PwaNotice } from './pwa-notice';

export const metadata = { manifest: '/manifest.webmanifest' };

export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <PwaNotice />
      </body>
    </html>
  );
}
```

## With a server

- Make a `public/offline.html`. It is shown for pages that are not there without a network. It is a file of its own, not a page of Next.js
- Name the pages that open again once they were seen: `okeru --visited '/articles/*'`. Next.js marks pages that it draws for each request as `no-store`, and those are never kept ([Pages your server draws](../server-pages.md))
- `days`, `entries` and the like need [a script of your own](../api/options.md#more-than-the-command-line-can-say)

If the app used next-pwa, read [Move from another library](../moving.md#from-next-pwa) first.
