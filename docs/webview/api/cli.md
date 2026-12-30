# Command line

```text
okeru-webview [folder] [--id <id>] [options]
okeru-webview dev [folder] [--id <id>] [--allow <what>] [--connect <address>] [--site <address>] [--service <type>]
okeru-webview helper [folder]
okeru-webview wasm
okeru-webview installer [app] [options]
okeru-webview signing [file ...] [options]
okeru-webview update-key [--id <id>]
```

Run it as `bunx @okeru/webview` (`npx @okeru/webview` with npm), or as `okeru-webview` in the scripts of `package.json`.

All of it can be in [okeru.config.ts or okeru.config.toml](config.md) instead, also the folder and the id. What is said here goes before it.

## Make the app

`[folder]` is the built web app, with `index.html` in it. Left out, it is the folder that the build wrote, such as `dist`, `build` or `out`.

| Option                                | What it is                                                                                                                                                                                            |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--id <id>`                           | what the app is called among all apps, such as `io.example.app`. It has to be here or in the file. Do not change it later                                                                             |
| `--icon <file>`                       | the picture that [the icon](../install.md#what-the-build-has-to-have) is made of (the icon in the manifest, or else `public/icon.png`)                                                                |
| `--out <folder>`                      | the folder to write into (`native`). A folder with other things in it is left alone, and is an error                                                                                                  |
| `--app-version <version>`             | the version that the systems show (the one in `package.json`)                                                                                                                                         |
| `--allow <what>`                      | what the app uses of the computer ([list](../permissions.md)). Say it again for more                                                                                                                  |
| `--connect <address>`                 | [where the page may connect to](../connect.md), such as `https://api.example.com`. Say it again for more                                                                                              |
| `--site <address>`                    | sites of others that open [in a window of the app](../connect.md#other-sites-in-a-window-of-the-app), such as `https://help.example.com`. Say it again for more                                       |
| `--read <folder>`, `--write <folder>` | For `--allow files`: a folder that [the app uses without asking](../disk.md#what-the-app-can-reach). Say it again for more. With either of them, all of `files` in the configuration file is left out |
| `--update <address>`                  | the folder on the web with [newer versions](../updates.md), and `--public-key <key>` with what `update-key` says                                                                                      |
| `--helper <path>`                     | the folder of your [functions in Rust](../rust.md), or another [program of your own](../helper.md), already built                                                                                     |
| `--click-through`                     | on macOS, [a click into a window behind another one](../tabs.md#windows-behind-another-one-on-macos) is for the page, too                                                                             |
| `--error-log`                         | writes errors and crashes of the app into a [log](../error-log.md) on the person's computer                                                                                                           |
| `--command <name>`                    | [what opens the app in a terminal](../command.md), such as `notes`                                                                                                                                    |
| `--service <type>`                    | with `--allow network`: the kind of [devices](../devices.md) that the app looks for, such as `_ipp._tcp`. Say it again for more                                                                       |
| `--may-run <line>`                    | a command that the page may run, where `any-command` would be too much ([only some commands](../commands.md#only-some-commands)). Say it again for more                                               |

## See it while you make it

`dev` runs the Vite of `[folder]` (`.`), and shows its page in the window of the app. `--id`, `--allow`, `--connect`, `--site`, `--service` and `--helper` are those above. More in [While you make the app](../developing.md).

`helper [folder]` builds the [functions in Rust](../rust.md) in that folder, or in the one that `helper` names in okeru.config.ts, and writes `@okeru/helper` for the page.

`wasm` builds the [Rust for the page](../../pwa/rust.md), in the folders that `wasm` names in okeru.config.ts. `dev` and the plugin of Vite do both by themselves.

## Make an installer

`[app]` is the folder with the app (`native`).

| Option             | What it is                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------- |
| `--out <folder>`   | the folder to write into (`release`)                                                                    |
| `--maker <name>`   | who makes the app, such as `"Example <hello@example.com>"` (the name of the app)                        |
| `--choices`        | whoever installs the app can [choose](../installer.md#let-people-choose)                                |
| `--license <file>` | the terms, a text                                                                                       |
| `--welcome <file>` | a text that is shown first                                                                              |
| `--picture <file>` | a PNG to show ([sizes](../installer.md#make-it-yours))                                                  |
| `--sign`           | [signs](../signing.md) the app and the installer. `--no-sign` leaves out what the file says             |
| `--store`          | makes a package for the [Microsoft Store](../store.md) instead (`.msix`). Only on Windows               |
| `--try`            | with `--store`: opens the app on this computer [as if it came from the Store](../store.md#try-it-first) |

## Get ready for signing

It says what is missing for [signing](../signing.md), and what to do next. On macOS, `[file ...]` are the `.cer` and the `.p8` that Apple gave you. They are put into the keychain.

| Option                  | What it is                                                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `--issuer <id>`         | the Issuer ID of App Store Connect, which the `.p8` takes                                                                   |
| `--github <owner/name>` | puts what `--sign` needs into the secrets of that repository, with `gh` ([GitHub Actions](../signing.md#on-github-actions)) |

## Make the key for updates

`okeru-webview update-key` makes the key that [newer versions](../updates.md) are signed with, and says what to write into the file. It takes `--id`, if the file does not say it. If there is a key already, it stays, and is only said again.

`--help` shows all of this, and `--version` the version. A mistake ends with the exit code 1.
