# hono

hono can draw in the browser (`hono/jsx/dom`) or on a server. okeru works with both. [Install](../install.md) the package first.

## In the browser

Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public`, and run `okeru` after the build. This one builds with Bun:

```json
{ "scripts": { "build": "bun build index.html --outdir dist --minify && okeru" } }
```

With Vite, add the plugin in place of the command, as in [React](react.md).

One component is enough to say that there is no network, that a new version is here, and to offer the installation:

```jsx
// src/PwaNotice.jsx
import { startPwa } from '@okeru/pwa';
import { useSyncExternalStore } from 'hono/jsx/dom';

const pwa = startPwa();

export function PwaNotice() {
  const { online, ready, canInstall } = useSyncExternalStore(pwa.subscribe, pwa.get, pwa.get);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {canInstall && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

The sample apps [budget](https://github.com/aozame-io/okeru/tree/main/examples/budget) and [check](https://github.com/aozame-io/okeru/tree/main/examples/check) are made this way.

## On a server

Add one line, before your routes:

```tsx
import { okeru } from '@okeru/pwa/hono';
import { Hono } from 'hono';

const app = new Hono();
app.use(okeru());
```

Put `icon.svg` or `icon.png`, and an `offline.html`, the page for when there is no network, into the folder of files that your server gives out as they are. Name that folder in the build:

```json
{ "scripts": { "build": "okeru public" } }
```

That is all. The app can be installed, and pages that have a head get what they need in it. Pages that link a manifest themselves are left as they are, so take that link out. If you use `compress()`, put it before `okeru()`.

To open pages again that were seen once, name them: `okeru public --visited '/articles/*'` ([Server-rendered pages](../server-pages.md)). For a button that installs the app, call [`startPwa()`](../install-button.md) in your code for the browser, and build that code into the same folder before `okeru` runs.

Every change to okeru is tried with a hono server on Bun. Node and Cloudflare Workers were tried by hand.
