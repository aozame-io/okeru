# Battery, sleep and being away

The app can do less on battery, save before the computer goes to sleep, and lock itself while nobody is there.

```sh
bunx @okeru/webview dist --id io.example.app --allow power --allow idle
```

## The battery

```ts
import { onPowerChanged } from '@okeru/webview/page';

const stop = onPowerChanged(({ battery, isPluggedIn }) => {
  const isLow = battery !== undefined && battery < 0.2 && !isPluggedIn;
  document.body.classList.toggle('saves-power', isLow);
});
```

It tells the state at once, and then each time that it has changed. `stop()` ends it. To read it only once, use `await powerInfo()`.

| Name          | What it is                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------- |
| `battery`     | from 0 to 1, such as `0.42` for 42%. `undefined` when there is none, as in most desktop computers |
| `isCharging`  | whether it is being charged. A full battery is not                                                |
| `isPluggedIn` | whether the power comes from the wall. Without a battery it is `true`                             |

It looks every 10 seconds. `onPowerChanged(listener, { every: 60_000 })` looks once a minute.

## Sleep

```ts
import { onSleepChanged } from '@okeru/webview/page';

const stop = onSleepChanged((state) => {
  if (state === 'sleep') localStorage.setItem('slept-at', String(Date.now()));
  else location.reload();
});
```

- It tells `'sleep'` just before the computer goes to sleep, and `'wake'` afterwards
- The computer does not wait for the page. Something short, such as writing a draft down, is mostly done in time, but do not count on it: save while the person works. What was not done goes on after it wakes up
- After it wakes up, the network may need some seconds
- To keep the computer from going to sleep, see [Keep the computer awake](awake.md)
- On Linux it needs systemd, or elogind. Elsewhere it tells nothing

## Being away

`idleTime()` gives for how many seconds nobody has touched the keys or the mouse, in any app:

```ts
import { idleTime } from '@okeru/webview/page';

const FIVE_MINUTES = 5 * 60;

setInterval(async () => {
  const seconds = await idleTime();
  if (seconds !== undefined && seconds > FIVE_MINUTES) document.body.classList.add('is-locked');
}, 10_000);
```

- It gives only the time. The app does not learn which keys were pressed, nor in which app
- Somebody who watches a video or reads touches nothing either
- On Linux it works on GNOME and on X11. Elsewhere, such as KDE on Wayland, it fails with a `NotSupportedError`

In a browser, `powerInfo()` and `idleTime()` give `undefined`, and the others tell nothing.
