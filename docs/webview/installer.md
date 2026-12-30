# Make an installer

```sh
bunx @okeru/webview installer native --maker "Example <hello@example.com>"
```

It is written into `release`. With it, the app is in the menu of the system, the file manager offers it for the kinds of
files in `file_handlers`, and [its links](links.md) open it.

| System  | The installer                                                                                                                                 |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | `.dmg`, from which the app is dragged to the applications                                                                                     |
| Windows | `-setup.exe`, for the person who opens it and without an administrator. Making it takes [NSIS](https://nsis.sourceforge.io) 3 on the computer |
| Linux   | `.deb`, for Debian, Ubuntu and what is made of them                                                                                           |

Whoever installs it has nothing to decide: the app goes to the usual place. On Windows, the last page offers a shortcut on the desktop.

## Let people choose

`--choices` makes an installer that asks:

| System  | What can be chosen                                                                      |
| ------- | --------------------------------------------------------------------------------------- |
| macOS   | a `.pkg` instead of the `.dmg`: only for oneself, or for everyone who uses the computer |
| Windows | only for oneself, or for everyone (an administrator has to allow it), and the folder    |
| Linux   | nothing more. A `.deb` is always for everyone, and knows its place                      |

A new version goes where the old one is. Removing the app touches nothing else in the folder.

## Make it yours

| Option             | What it does                                                                                                                                                                                                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--welcome <file>` | a text that is shown first, on Windows and in a `.pkg`                                                                                                                                                                                                                                    |
| `--license <file>` | the terms, a text. One has to agree to them on Windows and in a `.pkg`. In a `.dmg` and a `.deb` they lie beside the app                                                                                                                                                                  |
| `--picture <file>` | a PNG. On Windows it stands at the side (164×314, or a multiple). In a `.dmg` it lies behind the app, and the window has its size (such as 640×400: the app is at 27% of the width, the folder at 73%, both at 45% of the height). In a `.pkg` it is at the bottom left of the background |

The name, the terms and the texts can be [in many languages](languages.md).

On macOS, Finder arranges the `.dmg`. The first time, macOS asks you to allow that.

On Windows, an installer with `--choices` also runs without its windows: `/S`, with `/ALLUSERS` or `/CURRENTUSER`, and `/D=C:\folder` at the end.

With `--sign`, the app and the installer are [signed](signing.md) on the way. A new version is installed over the old one, by hand or [by the app itself](updates.md). Removing the app
leaves what it stored.

`--store` makes a package for the [Microsoft Store](store.md) instead, which signs it for you.

From code, it is `makeInstaller({ app: 'native', outdir: 'release', choices: true })`.
