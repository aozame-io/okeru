# In the page

All of these come from `@okeru/webview/page`. In a browser they do nothing, so that one build is enough for both.

| Function                              | Needs `--allow` | What it does                                                                                             |
| ------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------- |
| `isInWindow()`                        |                 | whether the page is in such a window                                                                     |
| `setMenu(menus)`                      |                 | puts up the [menus](../menus.md)                                                                         |
| `setTray(tray)`                       | `tray`          | puts a picture into [the tray](../tray.md). `null` takes it away                                         |
| `setShortcuts(keys)`                  | `shortcuts`     | sets [keys that work everywhere](../shortcuts.md). Gives those that could not be had                     |
| `opensAtLogin()`                      | `login`         | whether the app [opens at login](../login.md)                                                            |
| `setOpensAtLogin(wanted, { hidden })` | `login`         | changes that. With `hidden`, the window is not shown                                                     |
| `systemInfo()`                        |                 | which [system, version and processor](../computer.md) there is. `null` in a browser                      |
| `deviceInfo()`                        | `device`        | the [name and the addresses](../computer.md#its-name-and-addresses) of the computer. `null` in a browser |
| `systemLoad()`                        | `load`          | [how busy](../computer.md#how-busy-it-is) the computer is now. `null` in a browser                       |
| `watchSystemLoad(tell, { every })`    | `load`          | tells it again and again. Gives a function that ends it                                                  |
| `openApps()`                          | `apps`          | the [apps that are open](../computer.md#the-apps-that-are-open)                                          |
| `showWindow()`                        |                 | brings the window to the front                                                                           |
| `hideWindow()`                        | `tray`          | hides it, and the app goes on                                                                            |

All but `isInWindow()` and `watchSystemLoad()` give a promise. It fails with a `NotAllowedError`, which `watchSystemLoad()` throws, when the app did not say that it uses the thing.

Files, notifications, the clipboard, the camera and the others have the names of the web: [In the window](../in-the-window.md) and [What the app has to ask for](../permissions.md).
