# hono

hono can draw in the browser (`hono/jsx/dom`) or on a server. okeru works with both.

## In the browser

[Install](../install.md) the package. Put a square `icon.png` of 1024x1024 beside `package.json`, and run `okeru` after the build. This one builds with Bun:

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
  const { online, ready, way } = useSyncExternalStore(pwa.subscribe, pwa.get, pwa.get);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {way === 'prompt' && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

The sample apps [budget](https://github.com/aozame-io/okeru/tree/main/examples/budget) and [check](https://github.com/aozame-io/okeru/tree/main/examples/check) are made this way.

## On a server

Name the folder of files that your server gives out as they are. Here it is `public`, and the code for the browser is built into it:

```json
{ "scripts": { "build": "bun build client.ts --outdir public && okeru public" } }
```

Put an `offline.html` into that folder. It is shown for pages that are not kept. In the head of the pages the server draws, write the link to the manifest:

```html
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
```

The code for the browser starts okeru, and shows a button when a new version is here:

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa();
const button = document.querySelector<HTMLButtonElement>('#update')!;

pwa.subscribe(({ ready }) => {
  button.hidden = !ready;
});
button.addEventListener('click', () => pwa.update());
```

Pages that open again once they were seen are named on the command line: `okeru public --visited '/articles/*'` ([Pages your server draws](../server-pages.md)).
