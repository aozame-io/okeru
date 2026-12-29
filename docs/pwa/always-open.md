# Apps that stay open

For a board on the wall, a tablet at the counter, a dashboard: nobody reloads such a page, and the device sleeps in between.
Together with [keeping the screen on](keep-awake.md), these help. None of them starts the service worker.

## Do something again and again

```ts
import { every } from '@okeru/pwa';

const weather = every(30 * 60_000, async (signal) => {
  const answer = await fetch('/api/weather', { signal });
  if (!answer.ok) throw new Error(`The server said ${answer.status}`);
  document.querySelector('#weather')!.textContent = await answer.text();
});

document.querySelector('#reload')?.addEventListener('click', () => void weather.now());
```

It is done at once, and then again after each pause, given in milliseconds.

`setInterval()` stands still while the device sleeps, and then goes on with what was left. A page that was asleep all
night still shows yesterday's weather. `every()` goes by the clock: when the time has passed, it does it as soon as the page
is shown again, or within a minute of waking up.

| Option    | Left out                                    | What it is                                                                                                |
| --------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `first`   | at once                                     | milliseconds until it is done for the first time, but never longer than the pause. Below 0 is at once too |
| `retry`   | a minute, or the pause when that is shorter | milliseconds until the next try after one that failed, or a function that gives them                      |
| `timeout` | the pause                                   | milliseconds after which a try counts as failed                                                           |

- It failed when your function throws, so throw when the answer is not the one you wanted. The console says why
- After the `timeout`, the `signal` ends the `fetch()` it was given to, and it is tried again after `retry`
- It is never done twice at the same time
- `now()` does it at once, and gives whether it worked. `stop()` ends it for good

While the page is closed, nothing is done.

A page that shows what it kept from the last time needs nothing new yet. And a server that is down is better not asked every minute:

```ts
import { every } from '@okeru/pwa';

const pause = 30 * 60_000;
const savedAt = Number(localStorage.getItem('weather-at'));
const load = async (signal: AbortSignal) => {
  const answer = await fetch('/api/weather', { signal });
  if (!answer.ok) throw new Error(`The server said ${answer.status}`);
  localStorage.setItem('weather', await answer.text());
  localStorage.setItem('weather-at', String(Date.now()));
};
every(pause, load, {
  // What was kept is still new: wait until it is not
  first: savedAt + pause - Date.now(),
  // First after 20 seconds, then every 5 minutes
  retry: (failed) => (failed === 1 ? 20_000 : 5 * 60_000),
});
```

`retry` gets how many tries failed in a row, 1 for the first. After one that worked, it counts from the start again.

## Over the whole screen

```ts
import { toggleFullscreen } from '@okeru/pwa';

document.querySelector('#full')?.addEventListener('click', async () => {
  const now = await toggleFullscreen();
  if (now === 'unsupported') console.log('This browser cannot do it');
});
```

It gives `'on'` or `'off'` for how the page is shown now, `'refused'` when the browser did not do it, and `'unsupported'` where it cannot,
as on an iPhone. Browsers only do it when somebody clicks. It also works in Safari before 16.4, which has other names for it.

An installed app can fill the screen from the start on Android, with `"display": "fullscreen"` in the manifest.

## Opened as an app, or in a browser

```ts
import { openedAsApp } from '@okeru/pwa';

if (!openedAsApp()) console.log('Install the app to have it on the home screen');
```

It is `true` when the page was opened from its icon. For a button to install the app, take
[`startPwa()`](install-button.md): its `installed` is also `true` in the tab where somebody just installed it.

On a computer, a window that already filled the screen when the app was opened cannot be told from a tab, and gives `false`.

## Room on the device

```ts
import { askPersist, storageState } from '@okeru/pwa';

const { usage, quota, persisted } = await storageState();
console.log(`${usage} of ${quota} bytes`);
if (persisted === false) await askPersist();
```

When the device is full, browsers clear what sites have stored. `askPersist()` asks for yours to be left alone, and gives whether it will be.
In an installed app, `startPwa()` asks already, but not in Firefox, which puts a question to the person.

What the browser does not say is `undefined`. The numbers are rough: browsers blur them on purpose.
