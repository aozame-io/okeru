# Updates

You publish by uploading the new build. There is nothing else to do: people get it the next time they open
or reload the app **after** the app has found it.

An open page keeps the files of the version it was opened with, also when several newer versions arrive. It
is not reloaded behind the back of someone who is typing.

## Say that a new version is here

`ready` becomes `true` when a newer version has arrived, and `update()` reloads into it:

```ts
import { startPwa } from '@okeru/pwa';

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
> `update()` reloads the page, and what was typed and not saved is lost. Call it from a button. For a
> screen without anybody to press one, there is [`reload`](#a-screen-nobody-reloads).

In React, and in the same way with `hono/jsx`:

```tsx
import { startPwa } from '@okeru/pwa';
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

## A screen nobody reloads

On a screen on a wall, nobody presses a button. Say with `reload` when the page may be reloaded:

```ts
import { startPwa } from '@okeru/pwa';

let touched = 0;
addEventListener('pointerdown', () => {
  touched = Date.now();
});

startPwa({ reload: () => Date.now() - touched > 60_000 });
```

Once a new version has arrived, okeru calls it every 5 seconds, and reloads the page once when it gives `true`. It may
give a promise, so save what has to stay before you say `true`. It is not called without a network, and not
when somebody opens the app for the first time.

> [!WARNING]
> What was typed and not saved is lost. Give `false` for as long as somebody may be using the page.

## When it looks

When a page opens, every 60 minutes while it is open, and when someone comes back to it and the last look is
10 minutes or more ago. `startPwa({ every: 10 })` looks every 10 minutes, and
`every: 0` only when a page opens or somebody comes back to it.

The [video about the settings](api/config.md) shows `every`, `reload` and `update()` at work.

## Pages your server draws

They always come from the server while there is a network, so they are as new as the server is. `ready` is
about a version that arrived after the page was opened.
