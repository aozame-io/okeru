# In the page

All of these come from `@okeru/webview/page`. In a browser they do nothing, so that one build is enough for both. Only two fail there: `sendToWindow()`, so that nobody takes away what was not sent, and `callHelper()`, for its answer would be missed.

| Function                              | Needs `--allow`     | What it does                                                                                                                                           |
| ------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `isInWindow()`                        |                     | whether the page is in such a window                                                                                                                   |
| `appFetch(input, init)`               |                     | `fetch()` that [needs no CORS](../fetch.md), for the addresses in `fetch`. In a browser it is `fetch()` itself                                         |
| `setMenu(menus)`                      |                     | puts up the [menus](../menus.md)                                                                                                                       |
| `showContextMenu(event, items)`       |                     | opens a [right-click menu](../menus.md#the-right-click-menu) where the person has clicked                                                              |
| `setTray(tray)`                       | `tray`              | puts a picture into [the tray](../tray.md). `null` takes it away                                                                                       |
| `setWhenClosed(what)`                 | `tray` for `'tray'` | what happens [when the last window is closed](../closing.md): `'quit'`, `'dock'` or `'tray'`                                                           |
| `setShortcuts(keys)`                  | `shortcuts`         | sets [keys that work everywhere](../shortcuts.md). Gives those that could not be had                                                                   |
| `checkShortcut(key)`                  | `shortcuts`         | whether [the key is free](../shortcuts.md#is-a-key-free): `free`, `taken`, `unknown` or `unusable`                                                     |
| `opensAtLogin()`                      | `login`             | whether the app [opens at login](../login.md)                                                                                                          |
| `setOpensAtLogin(wanted, { hidden })` | `login`             | changes that. With `hidden`, the window is not shown                                                                                                   |
| `hasCommand()`                        |                     | whether a [terminal finds the app](../command.md)                                                                                                      |
| `setCommand(wanted)`                  |                     | changes that. Needs the option `command`                                                                                                               |
| `networkDevices(service, { wait })`   | `network`           | the [devices on the network](../devices.md) of this kind                                                                                               |
| `usbDevices()`                        | `usb`               | the [devices on USB](../devices.md#devices-on-usb)                                                                                                     |
| `bluetoothDevices()`                  | `bluetooth`         | what is [paired over Bluetooth](../devices.md#devices-on-bluetooth), and whether it is connected                                                       |
| `systemInfo()`                        |                     | which [system, version and processor](../computer.md) there is. `null` in a browser                                                                    |
| `deviceInfo()`                        | `device`            | the [name and the addresses](../computer.md#its-name-and-addresses) of the computer. `null` in a browser                                               |
| `systemLoad()`                        | `load`              | [how busy](../computer.md#how-busy-it-is) the computer is now. `null` in a browser                                                                     |
| `watchSystemLoad(tell, { every })`    | `load`              | tells it again and again. Gives a function that ends it                                                                                                |
| `openApps()`                          | `apps`              | the [apps that are open](../computer.md#the-apps-that-are-open)                                                                                        |
| `preventSleep({ screen })`            | `awake`             | [keeps the computer awake](../awake.md) until the function that it gives is called. With `screen`, the screen stays on too                             |
| `powerInfo()`                         | `power`             | the [battery](../power.md), and whether the computer is plugged in                                                                                     |
| `watchPower(tell, { every })`         | `power`             | tells that at once and after each change, until the function that it gives is called                                                                   |
| `watchSleep(tell)`                    | `power`             | tells `sleep` and `wake` when the computer [goes to sleep](../power.md#sleep) and wakes up                                                             |
| `idleTime()`                          | `idle`              | for how many seconds [nobody has touched the computer](../power.md#being-away)                                                                         |
| `screens()`                           |                     | the size and the place of [all screens](../display.md)                                                                                                 |
| `getSecret(name)`                     | `secrets`           | what the app [put away](../secrets.md) under this name, or `null`                                                                                      |
| `setSecret(name, text)`               | `secrets`           | puts a password or a token into the place that the system has for it. `null` takes it away                                                             |
| `canVerifyPerson()`                   | `identity`          | whether the system can [ask who the person is](../verify.md)                                                                                           |
| `verifyPerson(reason)`                | `identity`          | asks, and gives `'verified'`, `'refused'` or `'unavailable'`                                                                                           |
| `showWindow()`                        |                     | brings the window to the front                                                                                                                         |
| `hideWindow()`                        | `tray`              | hides it, and the app goes on                                                                                                                          |
| `startUpdates(options)`               |                     | looks for [newer versions](../updates.md) of the app and puts them in                                                                                  |
| `callHelper(name, value, files)`      |                     | calls a [program of your own](../helper.md) that you put into the app with `--helper`, and gives its answer                                            |
| `getWindowBounds()`                   |                     | gives [the state, the place and the size](../window-and-icon.md#how-large-it-is-and-where) of the window                                               |
| `setWindowState(state)`               |                     | makes it `maximized`, `minimized`, `fullscreen` or `normal`                                                                                            |
| `setTitleBarHeight(height)`           |                     | how high [the bar that the page paints](../title-bar.md) is. `0` takes the buttons away, too                                                           |
| `setAlwaysOnTop(wanted)`              | `top`               | keeps the window [in front of all others](../window-and-icon.md#in-front-of-all-others)                                                                |
| `openWindow(address, options)`        |                     | opens a page of the app in [another window](../tabs.md), at `left` and `top`, in `width` and `height`, and gives it `data`. Gives the id of the window |
| `onSent(receiver)`                    |                     | gets what other windows send to this one                                                                                                               |
| `sendToWindow(id, data)`              |                     | sends something to another window, and waits until it is there                                                                                         |
| `windowId()`                          |                     | gives the id of this window                                                                                                                            |
| `appWindows()`                        |                     | gives all windows of the app: `id`, `title` and `isOwn`                                                                                                |
| `onWindowsChanged(listener)`          |                     | tells when one opens, closes or has another title. Gives a function that ends it                                                                       |
| `droppedAt(event)`                    |                     | for `dragend`: where a [tab was let go](../tabs.md#drag-a-tab) outside of all windows of the app                                                       |
| `setProgress(part)`                   | `badge`             | shows [how far something has come](../window-and-icon.md#a-number-and-a-bar-on-the-icon) on the icon. `null` takes it away                             |

All but `isInWindow()`, `windowId()`, `onSent()`, `onWindowsChanged()`, `startUpdates()` and those that begin with `watch` give a promise. It fails with a `NotAllowedError` when the app did not say that it uses the thing. Those with `watch` give the function that ends them, and throw that error at once.

Files, notifications, the clipboard, the camera and the others have the names of the web: [In the window](../in-the-window.md) and [What the app has to ask for](../permissions.md).
