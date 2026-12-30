# React

This is for React with Vite. [React Router](react-router.md), [TanStack Router and TanStack Start](tanstack.md) and [Next.js](nextjs.md) have pages of their own.

## Set up

[Install](../install.md) the package. Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public`, and add the plugin. Leave `react()` and what else you have in `plugins`.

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
  const { online, ready, canInstall } = useSyncExternalStore(pwa.subscribe, pwa.get);
  return (
    <aside>
      {!online && <p>You are offline. You can go on.</p>}
      {ready && <button onClick={() => pwa.update()}>Show the new version</button>}
      {canInstall && <button onClick={() => void pwa.install()}>Install</button>}
    </aside>
  );
}
```

`startPwa()` can be called in several files. It starts once, and gives the same thing each time.

- Safari cannot be asked to install an app, so `install()` shows the person the steps there: [An install button](../install-button.md)
- `update()` reloads the page. Call it from a button only: [Updates](../updates.md)

## Try it

Run `bun run build` and `bunx vite preview`, open the page, stop the server and reload. `bun run dev` never works offline.

The sample apps [album](https://github.com/aozame-io/okeru/tree/main/examples/album) and [todo](https://github.com/aozame-io/okeru/tree/main/examples/todo) are made with React.
