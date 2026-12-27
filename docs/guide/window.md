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

| Option          | What it is                                                                                                                             |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `--id`          | what the app is called among all apps. Do not change it later: what the app stores is found by it                                      |
| `--out`         | the folder to write into (`native`)                                                                                                    |
| `--allow`       | what the app uses of the computer ([below](#what-the-app-has-to-ask-for))                                                              |
| `--app-version` | the version that the systems show (the one in `package.json`)                                                                          |
| `--mac`         | `arm64` (Apple silicon) or `x64` (Intel): on macOS, a smaller app that runs only on that kind of Mac. Without it, the app runs on both |

The name, the icon and the kinds of files are taken from the manifest (`short_name` or `name`, `icons`,
`file_handlers`, and `background_color`, which the window has until the page is there). An icon has to be a PNG.

## Make an installer

```sh
npx @okeru/webview installer native --maker "Example <hello@example.com>"
```

It is written into `release`. With it, the app is in the menu of the system, and the file manager offers it for the kinds of
files in `file_handlers`.

| System  | The installer                                                                                                                                 |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | `.dmg`, from which the app is dragged to the applications                                                                                     |
| Windows | `-setup.exe`, for the person who opens it and without an administrator. Making it takes [NSIS](https://nsis.sourceforge.io) 3 on the computer |
| Linux   | `.deb`, for Debian, Ubuntu and what is made of them                                                                                           |

Whoever installs it has nothing to decide: the app goes to the usual place. On Windows, the last page offers a shortcut on the desktop.

### Let people choose

`--choices` makes an installer that asks:

| System  | What can be chosen                                                                      |
| ------- | --------------------------------------------------------------------------------------- |
| macOS   | a `.pkg` instead of the `.dmg`: only for oneself, or for everyone who uses the computer |
| Windows | only for oneself, or for everyone (an administrator has to allow it), and the folder    |
| Linux   | nothing more. A `.deb` is always for everyone, and knows its place                      |

A new version goes where the old one is. Removing the app touches nothing else in the folder.

### Make it yours

| Option             | What it does                                                                                                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--welcome <file>` | a text that is shown first, on Windows and in a `.pkg`                                                                                                                                                                            |
| `--license <file>` | the terms, a text. One has to agree to them on Windows and in a `.pkg`. In a `.dmg` and a `.deb` they lie beside the app                                                                                                          |
| `--picture <file>` | a PNG. On Windows it stands at the side (164×314, or a multiple). In a `.dmg` it lies behind the app, and the window has its size (such as 640×400: the app is at 27% of the width, the folder at 73%, both at 45% of the height) |

On macOS, Finder arranges the `.dmg`. The first time, macOS asks you to allow that.

On Windows, an installer with `--choices` also runs without its windows: `/S`, with `/ALLUSERS` or `/CURRENTUSER`, and `/D=C:\folder` at the end.

It is a step of its own, so that you can sign the app in between. A new version is installed over the old one. Removing the app
leaves what it stored.

From code, it is `makeInstaller({ app: 'native', outdir: 'release', choices: true })`.

## What works in the window

There are no functions of its own to learn. What an installed web app has in Chrome and Edge is there under the same
name, also where the web view of the system does not have it:

| The page uses                                                                  | The window                                                                                                |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `showOpenFilePicker()`, `showSaveFilePicker()`                                 | shows the file dialog of the system                                                                       |
| `getFile()`, `createWritable()` of a file                                      | reads and writes the file that was chosen, also at a place in it (`seek`, `truncate`, `keepExistingData`) |
| `showDirectoryPicker()`                                                        | gives the folder that the person chose, with all that lies in it, to read and to write                    |
| `launchQueue`                                                                  | hands over the files that the app was opened with                                                         |
| `beforeunload`                                                                 | asks before it closes, when something would be lost                                                       |
| a link with `download` to a `blob:` or `data:` address                         | asks where to save it                                                                                     |
| `document.title`                                                               | shows it as the title of the window                                                                       |
| `window.open()` and `target="_blank"` to a page of the app, when it is clicked | opens it in another window                                                                                |
| `window.close()`                                                               | closes it, and asks as above                                                                              |
| `alert()`, `confirm()`, `print()`                                              | are there on macOS too, whose web view lacks them                                                         |
| a link to another site                                                         | opens it in the browser                                                                                   |
| a video or a sound of the app                                                  | reads only the part that is played                                                                        |

The window opens where it was closed, in the same size.

Files that are chosen with `<input type="file">` or dropped on the window (`drop`) arrive as they do in a browser. Put them into a
`FormData` and send them to your server with `fetch()`, or with `XMLHttpRequest` to show how far it has come. Three things to know:

- They come from `app://localhost` (`http://app.localhost` on Windows). Your server has to allow that origin (CORS)
- Sending a `<form action="https://…">` would take the window to another site, so it does not work. Use `fetch()`
- A dropped file can only be read. To write into the same file, let the person choose it with `showOpenFilePicker()`

A page can only touch the files that the person chose or opened the app with. It never learns where they are.

## What the app has to ask for

These work only when you say that the app uses them. A page that somebody else got into your app gets nothing more either.

```sh
npx @okeru/webview dist --id io.example.app --allow notifications --allow "camera=To show you to the others"
```

| `--allow`       | The page uses                                      | macOS               | Windows            | Linux              |
| --------------- | -------------------------------------------------- | ------------------- | ------------------ | ------------------ |
| `notifications` | `Notification`                                     | yes                 | yes                | yes                |
| `clipboard`     | `navigator.clipboard.readText()`, without a prompt | yes                 | yes                | yes                |
| `camera`        | `getUserMedia({ video: true })`                    | the person is asked | yes                | yes                |
| `microphone`    | `getUserMedia({ audio: true })`                    | the person is asked | yes                | yes                |
| `screen`        | `getDisplayMedia()`                                | the person chooses  | the person chooses | the person chooses |
| `location`      | `navigator.geolocation`                            | no                  | yes                | with GeoClue       |
| `tray`          | `setTray()`, see [below](#menus-the-tray-and-keys) | yes                 | yes                | with AppIndicator  |
| `shortcuts`     | `setShortcuts()`                                   | yes                 | yes                | on X11             |
| `login`         | `setOpensAtLogin()`                                | yes                 | yes                | yes                |

The text after `=` is what macOS shows when it asks for the camera or the microphone. From code, it is
`pack({ …, allow: { camera: 'To show you to the others', notifications: '' } })`.

When you sign the app for macOS with the hardened runtime, the camera and the microphone need the entitlements
`com.apple.security.device.camera` and `com.apple.security.device.audio-input` too.

## Menus, the tray and keys

The web has no names for these, so they are in `@okeru/webview/page`. In a browser they do nothing, and one build is enough for both.

```ts
import { setMenu, setOpensAtLogin, setShortcuts, setTray, showWindow } from '@okeru/webview/page';

await setMenu([
  {
    label: 'File',
    items: [
      { label: 'Reload', key: 'CmdOrCtrl+R', onClick: () => location.reload() },
      { role: 'separator' },
      { role: 'quit' },
    ],
  },
]);
// The app goes on when its window is closed
await setTray({
  staysOpen: true,
  items: [{ label: 'Open', onClick: showWindow }, { role: 'quit' }],
});
// Also while another app is in front. Those that another app has already come back
const taken = await setShortcuts({ 'CmdOrCtrl+Shift+Space': showWindow });
// Ask the person first
await setOpensAtLogin(true, { hidden: true });
```

- An entry has a `label`, and `key`, `checked`, `disabled` or `items` (a menu in the menu) as needed. With a `role` the system does it itself:
  `undo`, `redo`, `cut`, `copy`, `paste`, `selectAll`, `minimize`, `fullscreen`, `close`, `quit` or `separator`
- Calling one again takes the place of what was there. To mark an entry, call `setMenu()` again
- macOS shows the menus at the top of the screen, and always has the ones to quit and to edit
- A click on the picture in the tray brings the window back on Windows. On macOS and Linux it opens the menu, so put an entry
  for the window there
- On Linux, the tray needs `libayatana-appindicator3-1`, which the `.deb` recommends, and a desktop that shows it (GNOME needs an extension).
  Without it, `setTray()` fails. Keys that work everywhere are refused on Wayland, which has no way for them
- On Windows, opening the app again while its window is hidden starts it a second time. On macOS and Linux the window comes back
- `isInWindow()` says whether the page is in such a window

## What does not

- **A service worker.** There is none in the window, and none is needed: every file is on the computer. The new version of
  an app is a new download
- **An app that a server draws.** Only what is in the folder is shown
- **A path before your files.** Build for `/`, not for `/my-app/`
- **Updates by themselves.** A program that replaces itself has to be sure who made the new one, which takes keys that you keep
  safe. As long as okeru cannot do that well, it does not do it. Your app can ask your server for the newest version, and link to it
- **Running commands, and files that nobody chose.** A mistake in the page would then be a way into the whole computer. The person
  chooses a file or a folder, and the page has that
- `prompt()` on macOS, and frames that show other sites. Nobody has needed them yet. [Say so](https://github.com/aozame-io/okeru/issues) if you do
- On macOS, logging out stops at the app, which closes when nothing would be lost, and else asks. Then log out again

## What each system needs

| System  | Needs                                                                                               |
| ------- | --------------------------------------------------------------------------------------------------- |
| macOS   | 11 or later                                                                                         |
| Windows | the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Windows 11 has it |
| Linux   | WebKitGTK 4.1 (`libwebkit2gtk-4.1-0` on Ubuntu and Debian), and glibc 2.35 or later                 |

## Test your app

`@okeru/webview/test` opens the app in its real window and uses it from a test, in the same way on macOS, Windows and Linux. It works with every
test runner. This is one for `bun test`:

```ts
import { expect, test } from 'bun:test';

import { open } from '@okeru/webview/test';

test('a note is kept', async () => {
  await using app = await open({ app: 'native' });
  const page = await app.window();
  await page.fill('input[name=note]', 'milk');
  await page.press('Enter');
  expect(await page.text('li')).toBe('milk');

  app.choose('notes.txt');
  await page.click('#save');
  await page.text('#state', 'saved');
});
```

- `click()`, `fill()` and `text()` wait for what they name, for up to 10 seconds. `text()` also waits until the text has the second word in it.
  `evaluate()` runs a function in the page
- `app.choose()` says which files the person chooses in the next `showOpenFilePicker()` or `showSaveFilePicker()`, and `page.answer(true)` what
  they say to the next `confirm()`. Without them, they press Cancel. `page.said()` has what they were asked
- `app.window()` gives the next window, and `app.ended` the exit code
- The test uses a copy of the app, which begins with nothing stored. What you hand out has no way in for a test
- The clicks come from the page, not from a mouse. What needs a real one, such as a fullscreen page, does not work, and neither do
  `showDirectoryPicker()` and `<input type="file">`. In the copy, a Content Security Policy is loosened just enough for the test
- It can use up to five windows of the app at a time
- On a Linux without a screen, put `xvfb-run -a` before the command of the test

## Before you hand it out

- **Sign it.** okeru does not. macOS and Windows warn about an app that was downloaded and is not signed, or do not open it.
  Signing takes a certificate of yours, and on macOS Apple has to notarize the app too
- **Leave `NOTICES.txt` where it is.** It has the licenses of the parts of the window, which have to go with it
- On Windows, sign the `.exe` first, then make the installer, then sign that. On macOS, notarize the `.dmg`

## What has been tried

On every change, a small app is made on macOS (Apple silicon and Intel), Windows and Linux (x64 and arm64). There it reads and
writes files, is used with the keys (the file dialogs, `confirm()`, closing with something unsaved), sends files to a server that
were chosen or dropped with the mouse, and is installed and removed. The way to test an app above is used on
all of them too. How long the start and a file of 64 MB take is measured, and has a limit.

On all of them it opens a folder and uses the clipboard; on Windows and Linux also the notifications. An app that did not ask for
these is refused. An entry of a menu and of the tray is clicked, a key is pressed while the window is hidden, and the app puts itself into
the login and out again.

Not tried: a real camera and microphone, also that they are refused to an app that does not name them, notifications on macOS (nobody is there to allow them), a real login, `getDisplayMedia()`, an app that is signed with a real certificate, and other Linux systems than Ubuntu.
