# In the page

All of these come from `@okeru/webview/page`. In a browser they do nothing, except that `pasteIntoOtherApp()` copies the text, so that one build is enough for both.

| Function                              | Needs `--allow` | What it does                                                                                                                                  |
| ------------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `isInWindow()`                        |                 | whether the page is in such a window                                                                                                          |
| `setMenu(menus)`                      |                 | puts up the [menus](../menus.md)                                                                                                              |
| `setTray(tray)`                       | `tray`          | puts a picture into [the tray](../tray.md). `null` takes it away                                                                              |
| `setShortcuts(keys)`                  | `shortcuts`     | sets [keys that work everywhere](../shortcuts.md). Gives those that could not be had                                                          |
| `opensAtLogin()`                      | `login`         | whether the app [opens at login](../login.md)                                                                                                 |
| `setOpensAtLogin(wanted, { hidden })` | `login`         | changes that. With `hidden`, the window is not shown                                                                                          |
| `pasteIntoOtherApp(text)`             | `paste`         | [pastes](../paste.md) into the app that was in front before. Gives whether it did                                                             |
| `mayPaste()`                          | `paste`         | whether the system lets the app do that                                                                                                       |
| `askToPaste(guide?)`                  | `paste`         | shows the person where to allow it, with [steps beside it](../paste.md#the-steps-beside-the-settings). Gives what `mayPaste()` gives, at once |
| `openSettings(what)`                  | `what` itself   | opens [the page of the system's settings](../permissions.md#open-the-settings-of-the-system) for it. Gives whether there is one               |
| `showWindow()`                        |                 | brings the window to the front                                                                                                                |
| `hideWindow()`                        | `tray`          | hides it, and the app goes on                                                                                                                 |

All but `isInWindow()` give a promise. It fails with a `NotAllowedError` when the app did not say that it uses the thing.

Files, notifications, the clipboard, the camera and the others have the names of the web: [In the window](../in-the-window.md) and [What the app has to ask for](../permissions.md).
