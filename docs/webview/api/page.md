# In the page

All of these come from `@okeru/webview/page`. In a browser they do nothing, so that one build is enough for both.

| Function                              | Needs `--allow` | What it does                                                                                                               |
| ------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `isInWindow()`                        |                 | whether the page is in such a window                                                                                       |
| `setMenu(menus)`                      |                 | puts up the [menus](../menus.md)                                                                                           |
| `setTray(tray)`                       | `tray`          | puts a picture into [the tray](../tray.md). `null` takes it away                                                           |
| `setShortcuts(keys)`                  | `shortcuts`     | sets [keys that work everywhere](../shortcuts.md). Gives those that could not be had                                       |
| `opensAtLogin()`                      | `login`         | whether the app [opens at login](../login.md)                                                                              |
| `setOpensAtLogin(wanted, { hidden })` | `login`         | changes that. With `hidden`, the window is not shown                                                                       |
| `preventSleep({ screen })`            | `awake`         | [keeps the computer awake](../awake.md) until the function that it gives is called. With `screen`, the screen stays on too |
| `powerInfo()`                         | `power`         | the [battery](../power.md), and whether the computer is plugged in                                                         |
| `watchPower(tell, { every })`         | `power`         | tells that at once and after each change, until the function that it gives is called                                       |
| `watchSleep(tell)`                    | `power`         | tells `sleep` and `wake` when the computer [goes to sleep](../power.md#sleep) and wakes up                                 |
| `idleTime()`                          | `idle`          | for how many seconds [nobody has touched the computer](../power.md#being-away)                                             |
| `screens()`                           |                 | the size and the place of [all screens](../display.md)                                                                     |
| `getSecret(name)`                     | `secrets`       | what the app [put away](../secrets.md) under this name, or `null`                                                          |
| `setSecret(name, text)`               | `secrets`       | puts a password or a token into the place that the system has for it. `null` takes it away                                 |
| `showWindow()`                        |                 | brings the window to the front                                                                                             |
| `hideWindow()`                        | `tray`          | hides it, and the app goes on                                                                                              |

All but `isInWindow()` and those that begin with `watch` give a promise. It fails with a `NotAllowedError` when the app did not say that it uses the thing. Those with `watch` give the function that ends them, and throw that error at once.

Files, notifications, the clipboard, the camera and the others have the names of the web: [In the window](../in-the-window.md) and [What the app has to ask for](../permissions.md).
