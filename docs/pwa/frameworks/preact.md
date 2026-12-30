# Preact

## Set up

[Install](../install.md) the package. Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public`, and add the plugin. Leave `preact()` and what else you have in `plugins`.

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## Show what happens

One component is enough to say that there is no network, that a new version is here, and to offer the installation. It needs no `preact/compat`.

```jsx
// src/PwaNotice.jsx
import { startPwa } from '@okeru/pwa';
import { useEffect, useState } from 'preact/hooks';

const pwa = startPwa();

export function PwaNotice() {
  const [{ online, ready, canInstall }, setState] = useState(pwa.get());
  useEffect(() => pwa.subscribe(setState), []);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {canInstall && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

- Safari cannot be asked to install an app, so `install()` shows the person the steps there: [An install button](../install-button.md)
- `update()` reloads the page. Call it from a button only: [Updates](../updates.md)

## Try it

Run `bun run build` and `bunx vite preview`, open the page, stop the server and reload. `bun run dev` never works offline.

The sample app [calendar](https://github.com/aozame-io/okeru/tree/main/examples/calendar) is made with Preact.
