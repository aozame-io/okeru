# Command line

```text
okeru-webview [folder] [--id <id>] [options]
okeru-webview dev [folder] [--id <id>] [--allow <what>]
okeru-webview installer [app] [options]
```

Run it as `bunx @okeru/webview` (`npx @okeru/webview` with npm), or as `okeru-webview` in the scripts of `package.json`.

All of it can be in [okeru.config.ts](config.md) instead, also the folder and the id. What is said here goes before it.

## Make the app

`[folder]` is the built web app, with `index.html` and `manifest.webmanifest` in it.

| Option                    | What it is                                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `--id <id>`               | what the app is called among all apps, such as `io.example.app`. It has to be here or in the file. Do not change it later |
| `--out <folder>`          | the folder to write into (`native`). A folder with other things in it is left alone, and is an error                      |
| `--app-version <version>` | the version that the systems show (the one in `package.json`)                                                             |
| `--allow <what>`          | what the app uses of the computer ([list](../permissions.md)). Say it again for more                                      |
| `--mac <kind>`            | `arm64` (Apple silicon) or `x64` (Intel): on macOS, a smaller app for only that kind of Mac                               |
| `--helper <file>`         | a [program of your own](../helper.md) that goes into the app, already built                                               |

## See it while you make it

`dev` runs the Vite of `[folder]` (`.`), and shows its page in the window of the app. `--id`, `--allow` and `--helper` are those above. More in [While you make the app](../developing.md).

## Make an installer

`[app]` is the folder with the app (`native`).

| Option             | What it is                                                                       |
| ------------------ | -------------------------------------------------------------------------------- |
| `--out <folder>`   | the folder to write into (`release`)                                             |
| `--maker <name>`   | who makes the app, such as `"Example <hello@example.com>"` (the name of the app) |
| `--choices`        | whoever installs the app can [choose](../installer.md#let-people-choose)         |
| `--license <file>` | the terms, a text                                                                |
| `--welcome <file>` | a text that is shown first                                                       |
| `--picture <file>` | a PNG to show ([sizes](../installer.md#make-it-yours))                           |

`--help` shows all of this, and `--version` the version. A mistake ends with the exit code 1.
