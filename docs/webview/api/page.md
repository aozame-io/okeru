# In the page

All of these come from `@okeru/webview/page`. In a browser they do nothing, so that one build is enough for both. Only those that run programs fail there, for they have to give something back.

| Function                               | Needs `--allow` | What it does                                                                         |
| -------------------------------------- | --------------- | ------------------------------------------------------------------------------------ |
| `isInWindow()`                         |                 | whether the page is in such a window                                                 |
| `setMenu(menus)`                       |                 | puts up the [menus](../menus.md)                                                     |
| `setTray(tray)`                        | `tray`          | puts a picture into [the tray](../tray.md). `null` takes it away                     |
| `setShortcuts(keys)`                   | `shortcuts`     | sets [keys that work everywhere](../shortcuts.md). Gives those that could not be had |
| `opensAtLogin()`                       | `login`         | whether the app [opens at login](../login.md)                                        |
| `setOpensAtLogin(wanted, { hidden })`  | `login`         | changes that. With `hidden`, the window is not shown                                 |
| `showWindow()`                         |                 | brings the window to the front                                                       |
| `hideWindow()`                         | `tray`          | hides it, and the app goes on                                                        |
| `runCommand(program, args, options)`   | `any-command`   | [runs a program](../commands.md) and waits for its end                               |
| `runInShell(line, options)`            | `any-command`   | has the shell run a line                                                             |
| `startCommand(program, args, options)` | `any-command`   | begins a program, and gives its input and output as streams                          |
| `openTerminal(options)`                | `any-command`   | opens a [terminal](../commands.md#a-terminal) with the shell of the person           |

All but `isInWindow()` give a promise. It fails with a `NotAllowedError` when the app did not say that it uses the thing. `runCommand()` and `startCommand()` also take a command that is in [`commands`](../commands.md#only-some-commands).

Files, notifications, the clipboard, the camera and the others have the names of the web: [In the window](../in-the-window.md) and [What the app has to ask for](../permissions.md).
