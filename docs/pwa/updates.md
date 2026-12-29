# Updates

You publish by uploading the new build. There is nothing else to do: people get it the next time they open
or reload the app **after** the app has found it.

An open page keeps the files of the version it was opened with, also when several newer versions arrive. It
is not reloaded behind the back of someone who is typing. If you need one, you can [set a limit](#set-a-limit).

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

## Set a limit

Some people never press the button and keep the page open. With `within`, they get the new version in the time you
choose, in minutes:

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa({ every: 10, within: 50 });
const notice = document.querySelector('#notice')!;

pwa.subscribe(({ until }) => {
  notice.textContent =
    until === undefined ? '' : `Updates by itself at ${until.toLocaleTimeString()}`;
});
```

The time counts from when the page found the new version, and the page is reloaded when it is over. `until` is that
moment, and `undefined` while no new version is here. Without `within` there is no limit.

> [!WARNING]
> When the time is over, the page is reloaded even while someone is typing. Say when with `until`, and save what they typed.

`pagehide` comes just before the reload. This keeps what was typed, and puts it back afterwards:

```ts
const memo = document.querySelector<HTMLTextAreaElement>('#memo')!;
memo.value = localStorage.getItem('memo') ?? '';
addEventListener('pagehide', () => {
  localStorage.setItem('memo', memo.value);
});
```

Do not count on anything asynchronous in `pagehide`, such as sending to a server: it may be cut off.

- **To update within an hour of publishing**, keep `every` and `within` together at 60 minutes or less. `every` is
  [how often the page looks](#when-it-looks). Left out it is 60 minutes, so `within: 60` alone can take about two hours. `every: 0`
  does not work for this, since an open page then does not look
- Another version that arrives before then does not move the limit. The reload goes to the newest one that has arrived
- If the time ran out while the device slept, the page is reloaded when someone comes back to it. Without a network, it
  waits for one
- Less than a minute counts as a minute
- If your app asks with `beforeunload` before a page is left, it asks here too. The page is not reloaded if the person
  says no
- `every`, `within` and `reload` go to `startPwa()` in the code of the page, not into `okeru.config.ts`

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

## Decide with code of your own

`reload` can be any code. If your server has an API that answers with JSON such as `{ "force": true }`, for example, it
can make open pages update when you publish an urgent fix:

```ts
import { every, startPwa } from '@okeru/pwa';

let forced = false;
every(60_000, async (signal) => {
  const answer = await fetch('/api/update', { signal, cache: 'no-store' });
  if (!answer.ok) throw new Error(`/api/update: ${answer.status}`);
  forced = (await answer.json()).force === true;
});

startPwa({ every: 5, reload: () => forced });
```

This asks the API every minute, and looks for a new version every 5 minutes. Once the API says `force: true` and a new
version has arrived, the page is reloaded within 5 seconds. While the API cannot be reached, its last answer stands.

- `reload` is called every 5 seconds, so calling the API in it makes many requests. Keep the answer in a variable, as here
- Say `true` only after the new version is on all of your servers
- For as long as you say `true`, every later version also reloads the page as soon as it arrives. Go back to `false` when
  the urgent update is done
- Together with `within`, the page is reloaded at whichever comes first: a `true`, or the limit

> [!WARNING]
> A `true` reloads the page even while someone is typing. [Save what they typed](#set-a-limit).

## When it looks

When a page opens, every 60 minutes while it is open, and when someone comes back to it and the last look is
10 minutes or more ago. `startPwa({ every: 10 })` looks every 10 minutes, and
`every: 0` only when a page opens or somebody comes back to it.

The [video about the settings](api/config.md) shows `every`, `reload` and `update()` at work.

## Pages your server draws

They always come from the server while there is a network, so they are as new as the server is. `ready` is
about a version that arrived after the page was opened.
