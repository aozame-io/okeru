# Updates

You publish by uploading the new build. There is nothing else to do: people get it the next time they open
or reload the app **after** the app has found it.

An open page keeps the files of the version it was opened with, also when several newer versions arrive. It
is never reloaded behind the back of someone who is typing.

## Say that a new version is here

`ready` becomes `true` when a newer version has arrived, and `update()` reloads into it:

```ts
import { startPwa } from '@okeru/okeru';

const pwa = startPwa();
const button = document.querySelector<HTMLButtonElement>('#update')!;

pwa.subscribe(({ ready }) => {
  button.hidden = !ready;
});
button.addEventListener('click', () => {
  pwa.update();
});
```

> [!WARNING]
> `update()` reloads the page, and what was typed and not saved is lost. Call it from a button, not by
> itself.

In React, and in the same way with `hono/jsx`:

```tsx
import { startPwa } from '@okeru/okeru';
import { useSyncExternalStore } from 'react';

const pwa = startPwa();

export function UpdateButton() {
  const ready = useSyncExternalStore(
    pwa.subscribe,
    () => pwa.get().ready,
    () => false,
  );
  return ready ? <button onClick={() => pwa.update()}>Update</button> : null;
}
```

In Svelte, `startPwa()` is a store as it is: `$pwa.ready`.

The sample app [memo](https://github.com/aozame-io/okeru/blob/main/examples/memo/src/App.svelte) does this in Svelte.

## When it looks

When a page opens, every 60 minutes while it is open, and when someone comes back to it after 10 minutes or
more. `startPwa({ every: 10 })` looks every 10 minutes, and
`every: 0` only when a page opens or somebody comes back to it.

## Pages your server draws

They always come from the server while there is a network, so they are as new as the server is. `ready` is
about a version that arrived after the page was opened.
