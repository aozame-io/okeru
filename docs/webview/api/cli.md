# Command line

```text
okeru-webview [folder] [--id <id>] [options]
okeru-webview dev [folder] [--id <id>] [--allow <what>]
okeru-webview installer [app] [options]
okeru-webview signing [file ...] [options]
```

Run it as `bunx @okeru/webview` (`npx @okeru/webview` with npm), or as `okeru-webview` in the scripts of `package.json`.

All of it can be in [okeru.config.ts](config.md) instead, also the folder and the id. What is said here goes before it.

## Make the app

`[folder]` is the built web app, with `index.html` and `manifest.webmanifest` in it.

| Option                                | What it is                                                                                                                                                                                            |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--id <id>`                           | what the app is called among all apps, such as `io.example.app`. It has to be here or in the file. Do not change it later                                                                             |
| `--out <folder>`                      | the folder to write into (`native`). A folder with other things in it is left alone, and is an error                                                                                                  |
| `--app-version <version>`             | the version that the systems show (the one in `package.json`)                                                                                                                                         |
| `--allow <what>`                      | what the app uses of the computer ([list](../permissions.md)). Say it again for more                                                                                                                  |
| `--read <folder>`, `--write <folder>` | For `--allow files`: a folder that [the app uses without asking](../disk.md#what-the-app-can-reach). Say it again for more. With either of them, all of `files` in the configuration file is left out |
| `--mac <kind>`                        | `arm64` (Apple silicon) or `x64` (Intel): on macOS, a smaller app for only that kind of Mac                                                                                                           |

## See it while you make it

`dev` runs the Vite of `[folder]` (`.`), and shows its page in the window of the app. `--id` and `--allow` are those above. More in [While you make the app](../developing.md).

## Make an installer

`[app]` is the folder with the app (`native`).

| Option             | What it is                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `--out <folder>`   | the folder to write into (`release`)                                                        |
| `--maker <name>`   | who makes the app, such as `"Example <hello@example.com>"` (the name of the app)            |
| `--choices`        | whoever installs the app can [choose](../installer.md#let-people-choose)                    |
| `--license <file>` | the terms, a text                                                                           |
| `--welcome <file>` | a text that is shown first                                                                  |
| `--picture <file>` | a PNG to show ([sizes](../installer.md#make-it-yours))                                      |
| `--sign`           | [signs](../signing.md) the app and the installer. `--no-sign` leaves out what the file says |

## Get ready for signing

It says what is missing for [signing](../signing.md), and what to do next. On macOS, `[file ...]` are the `.cer` and the `.p8` that Apple gave you. They are put into the keychain.

| Option                  | What it is                                                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `--issuer <id>`         | the Issuer ID of App Store Connect, which the `.p8` takes                                                                   |
| `--github <owner/name>` | puts what `--sign` needs into the secrets of that repository, with `gh` ([GitHub Actions](../signing.md#on-github-actions)) |

`--help` shows all of this, and `--version` the version. A mistake ends with the exit code 1.
