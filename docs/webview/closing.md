# When the window is closed

An app ends when its last window is closed. `setWhenClosed()` changes that, such as for a timer, for music or for messages.

```ts
import { setWhenClosed } from '@okeru/webview/page';

await setWhenClosed('dock');
```

Call it when the page starts, or when the person changes it in the settings of your app.

| Value    | What the button to close the last window does                        | What brings the window back                          |
| -------- | -------------------------------------------------------------------- | ---------------------------------------------------- |
| `'quit'` | the app ends. This is so when you say nothing                        |                                                      |
| `'dock'` | the app goes on, and stays in the Dock or, minimized, in the taskbar | a click there                                        |
| `'tray'` | the app goes on, and is seen only in [the tray](tray.md)             | an entry of its menu. On Windows, also a click on it |

The page goes on, too, so a timer keeps running. The systems may slow it down while nobody sees it. With several windows, all but the last one are closed as always.

## Only in the tray

```ts
import { setTray, setWhenClosed, showWindow } from '@okeru/webview/page';

await setTray({
  tooltip: 'Notes',
  items: [{ label: 'Open', onClick: showWindow }, { role: 'quit' }],
});
await setWhenClosed('tray');
```

This needs `--allow tray`. Put an entry to open the window and one to quit into the menu, as here.

## The person can always get back

- Opening the app once more, from the Start menu, Finder or the list of apps, brings the window back
- When there is no picture in the tray, `'tray'` does the same as `'dock'`. This also goes for a Linux desktop that does not show the tray
- With `'dock'` on Windows and Linux, closing the minimized window once more from the taskbar ends the app. On macOS it is **Quit** in the Dock or in the menu
- `{ role: 'quit' }` in a menu ends the app in every case. When something would be lost, the window comes back and [asks first](files.md#ask-before-something-is-lost)
