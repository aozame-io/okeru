# In the page

All of these come from `@okeru/webview/page`. In a browser they do nothing, so that one build is enough for both.

| Function                              | Needs `--allow`     | What it does                                                                                 |
| ------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------- |
| `isInWindow()`                        |                     | whether the page is in such a window                                                         |
| `setMenu(menus)`                      |                     | puts up the [menus](../menus.md)                                                             |
| `showContextMenu(event, items)`       |                     | opens a [right-click menu](../menus.md#the-right-click-menu) where the person has clicked    |
| `setTray(tray)`                       | `tray`              | puts a picture into [the tray](../tray.md). `null` takes it away                             |
| `setWhenClosed(what)`                 | `tray` for `'tray'` | what happens [when the last window is closed](../closing.md): `'quit'`, `'dock'` or `'tray'` |
| `setShortcuts(keys)`                  | `shortcuts`         | sets [keys that work everywhere](../shortcuts.md). Gives those that could not be had         |
| `opensAtLogin()`                      | `login`             | whether the app [opens at login](../login.md)                                                |
| `setOpensAtLogin(wanted, { hidden })` | `login`             | changes that. With `hidden`, the window is not shown                                         |
| `showWindow()`                        |                     | brings the window to the front                                                               |
| `hideWindow()`                        | `tray`              | hides it, and the app goes on                                                                |

All but `isInWindow()` give a promise. It fails with a `NotAllowedError` when the app did not say that it uses the thing.

Files, notifications, the clipboard, the camera and the others have the names of the web: [In the window](../in-the-window.md) and [What the app has to ask for](../permissions.md).
