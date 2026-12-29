# Keep the computer awake

While the app writes a video, sends a large file or plays music, the computer should not go to sleep. While it shows a presentation, the screen should not go off either:

```ts
import { preventSleep } from '@okeru/webview/page';

export async function work(task: () => Promise<void>) {
  const allowSleep = await preventSleep();
  try {
    await task();
  } finally {
    await allowSleep();
  }
}
```

| What you call                    | The computer sleeps by itself | The screen goes off by itself |
| -------------------------------- | ----------------------------- | ----------------------------- |
| `preventSleep()`                 | no                            | yes                           |
| `preventSleep({ screen: true })` | no                            | no                            |

```sh
bunx @okeru/webview dist --id io.example.app --allow awake
```

- It lasts until you call the function that it gave. Several parts of the app can ask at once: each has a function of its own
- It goes on while the window is hidden or minimized. It ends when the window closes or the page is loaded again, and also when the app crashes
- Do it only while there is something to do. The battery runs down faster
- The person can still put the computer to sleep, by the menu or by closing the lid. Windows and macOS do not let an app stop that
- On battery, newer laptops with Windows (Modern Standby) may stop it some minutes after the time at which they would sleep
- On Linux, the desktop does it: GNOME, KDE and others that have the same interface. Elsewhere it fails with a `NotSupportedError`
- In a browser it does nothing

## Only the screen, with the function of the web

`navigator.wakeLock`, and [`keepAwake()` of `@okeru/pwa`](../pwa/keep-awake.md), work in the window as they do in a browser, without `--allow`. Take them when the same app is used in the browser too. They end while the window is hidden, and on macOS and Linux they begin only after the person has clicked or pressed a key.
