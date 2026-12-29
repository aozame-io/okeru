# Preact

## Set up

[Install](../install.md) the package. Put a square `icon.png` of 1024x1024 beside `package.json`, and add the plugin. Leave `preact()` and what else you have in `plugins`.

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
  const [{ online, ready, way }, setState] = useState(pwa.get());
  useEffect(() => pwa.subscribe(setState), []);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {way === 'prompt' && <button onClick={() => pwa.install()}>Install</button>}
    </aside>
  );
}
```

- In Safari and inside other apps, `way` is another word, and you show steps in place of a button: [An install button](../install-button.md)
- `update()` reloads the page. Call it from a button only: [Updates](../updates.md)

## Try it

Run `npm run build` and `npx vite preview`, open the page, stop the server and reload. `npm run dev` never works offline.

The sample app [calendar](https://github.com/aozame-io/okeru/tree/main/examples/calendar) is made with Preact.
