# Move from Electron or Tauri

Your pages stay as they are. What changes is what is around them: `@okeru/webview` has no main process and no window that you program. This page helps you to see whether it fits, and what takes the place of what.

## Does it fit?

Stay with Electron or Tauri if one of these is true:

- The app has to run on Macs with Intel
- The page has to look the same on every system. As in Tauri, it is shown by the web view of the system: WebKit on macOS and Linux, and Chromium on Windows
- Your own native code reaches into the window itself
- Most of the app is in the main process, or in Rust that uses much of Tauri

[Limitations](limits.md) has the rest, and [the comparison](compare.md) has sizes and times.

## Begin with the pages

1. Build only the pages into a folder, for `/`
2. Open them in the browser. What fails without Electron or Tauri is what you have to replace
3. Run `bunx @okeru/webview --id io.example.app`, and open the app
4. Replace one thing after another with the table below

## What takes the place of what

| What it does                     | Electron                       | Tauri                      | `@okeru/webview`                                                           |
| -------------------------------- | ------------------------------ | -------------------------- | -------------------------------------------------------------------------- |
| Settings of the app              | `main.js`, electron-builder    | `tauri.conf.json`          | [okeru.config.ts](api/config.md)                                           |
| What the page may do             | `preload`, `contextBridge`     | capabilities               | [`allow`](permissions.md)                                                  |
| Code of your own beside the page | `ipcMain`, `ipcRenderer`       | commands, `invoke()`       | [functions in Rust](rust.md), or [a helper](helper.md) in another language |
| File dialogs                     | `dialog`                       | the dialog plugin          | [`showOpenFilePicker()`](files.md) and the others of the web               |
| Files by path                    | `fs`                           | the file system plugin     | [files and folders by path](disk.md)                                       |
| Run programs                     | `child_process`                | the shell plugin           | [commands](commands.md)                                                    |
| Requests without CORS            | `net`                          | the HTTP plugin            | [`appFetch()`](fetch.md)                                                   |
| Menus                            | `Menu`                         | `Menu`                     | [`setMenu()`](menus.md)                                                    |
| Tray                             | `Tray`                         | `TrayIcon`                 | [`setTray()`](tray.md)                                                     |
| Notifications                    | `Notification`                 | the notification plugin    | [`notify()`](notifications.md)                                             |
| Keys that work everywhere        | `globalShortcut`               | the global shortcut plugin | [`setShortcuts()`](shortcuts.md)                                           |
| More windows                     | `BrowserWindow`                | `WebviewWindow`            | [`openWindow()`](tabs.md), or `window.open()`                              |
| Links that open the app          | `setAsDefaultProtocolClient()` | the deep link plugin       | [`protocol_handlers`](links.md) in the manifest                            |
| Only one window                  | `requestSingleInstanceLock()`  | the single instance plugin | [`launch_handler`](links.md#stay-in-one-window) in the manifest            |
| Open at login                    | `setLoginItemSettings()`       | the autostart plugin       | [`setOpensAtLogin()`](login.md)                                            |
| Passwords and tokens             | `safeStorage`                  | the stronghold plugin      | [`setSecret()`](secrets.md)                                                |
| Settings that the app remembers  | electron-store                 | the store plugin           | [`localStorage`](storage.md)                                               |
| Keep the computer awake          | `powerSaveBlocker`             |                            | [`preventSleep()`](awake.md)                                               |
| Open a page in the browser       | `shell.openExternal()`         | the opener plugin          | a link, as on the web                                                      |
| New versions                     | electron-updater               | the updater plugin         | [updates](updates.md)                                                      |
| Where the window was             | electron-window-state          | the window state plugin    | nothing to do. The window opens where it was closed                        |

There is no database such as SQLite. Use IndexedDB, or read the database in [a function in Rust](rust.md).

## The page connects to nothing at first

Write every server that the page speaks to, and every other site that it loads from, into [`connect`](connect.md). This is what is most often forgotten.

## The people who have your app already

- **What they stored does not come along by itself.** The page comes from another address, so it does not see the old `localStorage` and IndexedDB. Bring out one last version of the old app that [saves a copy into a file](storage.md#let-people-save-a-copy), and let the new one read it
- **The old app does not update itself into the new one.** okeru updates only apps that it made. Tell people in the old app where the new one is
- The new app is installed beside the old one. Ask people to remove the old one, above all when both open the same links or files
