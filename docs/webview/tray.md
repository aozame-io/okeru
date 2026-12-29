# The tray

A small picture beside the clock. With `setWhenClosed('tray')`, the app goes on there [when its window is closed](closing.md).

```ts
import { setTray, setWhenClosed, showWindow } from '@okeru/webview/page';

await setTray({
  tooltip: 'Notes',
  items: [{ label: 'Open', onClick: showWindow }, { role: 'quit' }],
});
await setWhenClosed('tray');
```

The app has to say that it uses the tray:

```sh
bunx @okeru/webview dist --id io.example.app --allow tray
```

| Field        | What it is                                                                              |
| ------------ | --------------------------------------------------------------------------------------- |
| `items`      | the entries of its menu, written as in [Menus](menus.md)                                |
| `staysOpen`  | the older way to write `setWhenClosed('tray')`. On macOS the app stays in the Dock, too |
| `tooltip`    | shown when the mouse is on the picture                                                  |
| `icon`       | the way to a PNG in the app, such as `/tray.png`. Without it, it is the icon of the app |
| `isTemplate` | on macOS: the picture is a form in black, and gets the colour that the others have      |
| `onClick`    | what happens on a click. Not on Linux, where a click opens the menu                     |

`setTray(null)` takes it away. `hideWindow()` hides the window, and `showWindow()` brings it back.

- **A way back.** A click brings the window back on Windows. On macOS and Linux it opens the menu, so always put an entry for the window there
- **On Linux**, the tray needs `libayatana-appindicator3-1`, which the `.deb` recommends, and a desktop that shows it. GNOME needs an extension. Without it, `setTray()` fails
- **Opening the app again** while its window is hidden brings the window back. The app is not started a second time
