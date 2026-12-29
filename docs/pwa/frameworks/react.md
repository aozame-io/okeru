# React

This is for React with Vite. For Next.js, see [its own page](nextjs.md).

## Set up

[Install](../install.md) the package. Put a square `icon.png` of 1024x1024 beside `package.json`, and add the plugin. Leave `react()` and what else you have in `plugins`.

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

## Show what happens

One component is enough to say that there is no network, that a new version is here, and to offer the installation. Put `<PwaNotice />` anywhere in the app.

```tsx
// src/PwaNotice.tsx
import { startPwa } from '@okeru/pwa';
import { useSyncExternalStore } from 'react';

const pwa = startPwa();

export function PwaNotice() {
  const { online, ready, way } = useSyncExternalStore(pwa.subscribe, pwa.get);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {way === 'prompt' && <button onClick={() => void pwa.install()}>Install</button>}
    </aside>
  );
}
```

`startPwa()` can be called in several files. It starts once, and gives the same thing each time.

- In Safari and inside other apps, `way` is another word, and you show steps in place of a button: [An install button](../install-button.md)
- `update()` reloads the page. Call it from a button only: [Updates](../updates.md)

## Try it

Run `npm run build` and `npx vite preview`, open the page, stop the server and reload. `npm run dev` never works offline.

The sample apps [album](https://github.com/aozame-io/okeru/tree/main/examples/album) and [todo](https://github.com/aozame-io/okeru/tree/main/examples/todo) are made with React.
