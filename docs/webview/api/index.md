# API

| Page                                      | What is there                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| [Command line](cli.md)                    | make the app and its installer                                           |
| [okeru.config.ts](config.md)              | the options in a file, and the plugin of Vite                            |
| [From code](pack.md)                      | `pack()` and `makeInstaller()`                                           |
| [In the page](page.md)                    | menus, the tray, keys, login, and the window                             |
| [Functions for windows](windows.md)       | state, size, title bar, and several windows                              |
| [Functions for menus and keys](menus.md)  | menus, the tray, global shortcuts, login, and the settings               |
| [Functions for the computer](computer.md) | the system, load, screens, power, sleep and devices                      |
| [Functions for programs](programs.md)     | commands, terminals, helpers, `appFetch()`, pasting, signing in, secrets |
| [Functions for files](files.md)           | List, read, write, move, delete and watch by path                        |
| [In a test](test.md)                      | open the app and use it from a test                                      |

## Entry points of the package

| Import                  | Where it runs        | What it has                             |
| ----------------------- | -------------------- | --------------------------------------- |
| `@okeru/webview`        | in your scripts      | `pack()`, `makeInstaller()`             |
| `@okeru/webview/config` | in `okeru.config.ts` | `defineConfig()`                        |
| `@okeru/webview/vite`   | in `vite.config.ts`  | `webview()`, the plugin of Vite         |
| `@okeru/webview/page`   | in the page          | what the web has no functions for       |
| `@okeru/webview/files`  | The page             | Functions for files and folders by path |
| `@okeru/webview/test`   | in your tests        | `open()`                                |

Every entry point has its types. The functions that the window adds under the names of the web are in [In the window](../in-the-window.md).
