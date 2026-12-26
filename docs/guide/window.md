# A window of its own

`@okeru/webview` makes a built web app an app that opens in a window of its own, on macOS, Windows and Linux.
Nobody has to install it from a browser. The pages are shown by the web view that the system already has, so no
browser is packed with the app, and you need no Rust.

If your app is fine in a browser, you do not need this: `@okeru/pwa` lets people install it from there, and updates
reach them by themselves. A window of its own is for an app that you hand out as a file.

## Make the app

```sh
npm install -D @okeru/webview
npm run build
npx @okeru/webview dist --id io.example.app
```

`dist` needs an `index.html` and a `manifest.webmanifest` (or `manifest.json`). The app is written into `native`:

| System  | What is in `native`                                                    |
| ------- | ---------------------------------------------------------------------- |
| macOS   | `<name>.app`, for Apple silicon and Intel                              |
| Windows | `<name>.exe` and what belongs to it. Hand out the whole folder         |
| Linux   | the program `<name>` and what belongs to it. Hand out the whole folder |

It is made for the system that you run the command on. For all three, run it on all three, such as in GitHub Actions.

| Option          | What it is                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------- |
| `--id`          | what the app is called among all apps. Do not change it later: what the app stores is found by it |
| `--out`         | the folder to write into (`native`)                                                               |
| `--app-version` | the version that macOS shows (the one in `package.json`)                                          |

The name, the icon and the kinds of files are taken from the manifest (`short_name` or `name`, `icons`,
`file_handlers`). An icon has to be a PNG.

## What works in the window

There are no functions of its own to learn. What an installed web app has in Chrome and Edge is there under the same
name, also where the web view of the system does not have it:

| The page uses                                          | The window                                          |
| ------------------------------------------------------ | --------------------------------------------------- |
| `showOpenFilePicker()`, `showSaveFilePicker()`         | shows the file dialog of the system                 |
| `getFile()`, `createWritable()` of a file              | reads and writes the file that was chosen           |
| `launchQueue`                                          | hands over the files that the app was opened with   |
| `beforeunload`                                         | asks before it closes, when something would be lost |
| a link with `download` to a `blob:` or `data:` address | asks where to save it                               |
| `document.title`                                       | shows it as the title of the window                 |
| a link to another site                                 | opens it in the browser                             |

A page can only touch the files that the person chose or opened the app with. It never learns where they are.

## What does not

- **A service worker.** There is none in the window, and none is needed: every file is on the computer. The new version of
  an app is a new download
- **An app that a server draws.** Only what is in the folder is shown
- **A path before your files.** Build for `/`, not for `/my-app/`
- Notifications, a tray, menus of your own, opening folders, new windows, and frames that show other sites
- Your own server gets requests from `app://localhost` (`http://app.localhost` on Windows). It has to allow that origin (CORS)

## What each system needs

| System  | Needs                                                                                               |
| ------- | --------------------------------------------------------------------------------------------------- |
| macOS   | 11 or later                                                                                         |
| Windows | the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Windows 11 has it |
| Linux   | WebKitGTK 4.1 (`libwebkit2gtk-4.1-0` on Ubuntu and Debian), and glibc 2.35 or later                 |

## Before you hand it out

- **Sign it.** okeru does not. macOS and Windows warn about an app that was downloaded and is not signed, or do not open it.
  Signing takes a certificate of yours, and on macOS Apple has to notarize the app too
- **Leave `NOTICES.txt` where it is.** It has the licenses of the parts of the window, which have to go with it
- On Windows and Linux, the app is not yet offered for files in the file manager, and the `.exe` has no icon of its own
  (the window has)

## What has been tried

On every change, a small app is made and opened on macOS (Apple silicon and Intel), Windows and Linux (x64 and arm64), and
reads and writes a file there. The file dialogs have only been looked at on Linux, and no signed app has been tried yet.
