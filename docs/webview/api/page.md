# In the page

All of these come from `@okeru/webview/page`. In a browser they do nothing, so that one build is enough for both. Only `sendToWindow()` fails there, so that nobody takes away what was not sent.

| Function                              | Needs `--allow` | What it does                                                                                                                                           |
| ------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `isInWindow()`                        |                 | whether the page is in such a window                                                                                                                   |
| `setMenu(menus)`                      |                 | puts up the [menus](../menus.md)                                                                                                                       |
| `setTray(tray)`                       | `tray`          | puts a picture into [the tray](../tray.md). `null` takes it away                                                                                       |
| `setShortcuts(keys)`                  | `shortcuts`     | sets [keys that work everywhere](../shortcuts.md). Gives those that could not be had                                                                   |
| `opensAtLogin()`                      | `login`         | whether the app [opens at login](../login.md)                                                                                                          |
| `setOpensAtLogin(wanted, { hidden })` | `login`         | changes that. With `hidden`, the window is not shown                                                                                                   |
| `showWindow()`                        |                 | brings the window to the front                                                                                                                         |
| `hideWindow()`                        | `tray`          | hides it, and the app goes on                                                                                                                          |
| `getWindowBounds()`                   |                 | gives [the state, the place and the size](../window-and-icon.md#how-large-it-is-and-where) of the window                                               |
| `setWindowState(state)`               |                 | makes it `maximized`, `minimized`, `fullscreen` or `normal`                                                                                            |
| `setAlwaysOnTop(wanted)`              | `top`           | keeps the window [in front of all others](../window-and-icon.md#in-front-of-all-others)                                                                |
| `openWindow(address, options)`        |                 | opens a page of the app in [another window](../tabs.md), at `left` and `top`, in `width` and `height`, and gives it `data`. Gives the id of the window |
| `onSent(receiver)`                    |                 | gets what other windows send to this one                                                                                                               |
| `sendToWindow(id, data)`              |                 | sends something to another window, and waits until it is there                                                                                         |
| `windowId()`                          |                 | gives the id of this window                                                                                                                            |
| `appWindows()`                        |                 | gives all windows of the app: `id`, `title` and `isOwn`                                                                                                |
| `onWindowsChanged(listener)`          |                 | tells when one opens, closes or has another title. Gives a function that ends it                                                                       |
| `droppedAt(event)`                    |                 | for `dragend`: where a [tab was let go](../tabs.md#drag-a-tab) outside of all windows of the app                                                       |

All but `isInWindow()`, `windowId()`, `onSent()` and `onWindowsChanged()` give a promise. It fails with a `NotAllowedError` when the app did not say that it uses the thing.

Files, notifications, the clipboard, the camera and the others have the names of the web: [In the window](../in-the-window.md) and [What the app has to ask for](../permissions.md).
