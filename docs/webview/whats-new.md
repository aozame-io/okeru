# What's new

What changed for `@okeru/webview`, newest first. All packages get the same version at the same time. For the others, see what's new in [@okeru/pwa](../pwa/whats-new.md) and [@okeru/mobile](../mobile/whats-new.md). `bunx @okeru/webview --version` says which one you have.

## 0.2.0-alpha.8

31 December 2026

**Added:**

- [`signInAt()`](signing-in.md) signs the person in with Google, GitHub and others in their browser, and gives the page the link that comes back. It is the same as in `@okeru/mobile`

## 0.2.0-alpha.7

31 December 2026

**Added:**

- What the window says itself can be [in other words and in more languages](languages.md#what-the-window-says): before it closes with changes that are not saved, when the page hangs, and in menus
- The window speaks traditional Chinese too
- When the page sets `document.documentElement.lang`, [the window goes on in that language](languages.md#when-people-choose-the-language-in-the-app)

**Changed:**

- On Windows, the buttons of the questions of the window say what they do, such as `Wait` and `Reload`, and not `Yes` and `No`

**Fixed:**

- On a Mac, the button of `confirm()` that cancels is in the language of the person, and no longer always `Cancel`
- On a Mac, Escape leaves the window open in every language when the window asks before it closes

## 0.2.0-alpha.6

31 December 2026

**You may have to change:**

- `every` of [`onSystemLoad()`](computer.md#how-busy-it-is) and [`onPowerChanged()`](power.md) is called `everyMs` now. It is in milliseconds, while `every` of `startPwa()` is in minutes. The old name does nothing

**Added:**

- What people see outside of the page can be [in many languages](languages.md): the name of the app, why it wants the camera and others, the entries in the menu of a file, the terms, and what the installer for Windows says
- The installer for Windows speaks traditional Chinese too
- In `allow`, write `true` for what nobody is asked about: `notifications: true`. The empty text works as before. On a Mac, the build tells you where a reason is missing

**Changed:**

- When the app lacks something in [`allow`](permissions.md), the `NotAllowedError` names what to add
- A command, an option or a value that is written wrong is answered with the nearest right one, such as `Did you mean --allow?`
- TypeScript knows `showOpenFilePicker()`, `showSaveFilePicker()`, `showDirectoryPicker()` and `launchQueue` once the page [imports from `@okeru/webview/page`](files.md)

**Fixed:**

- On Linux, a video or a sound of the app did not always play while the computer was busy

## 0.2.0-alpha.5

30 December 2026

**Fixed:**

- On Linux, an app no longer crashes now and then at the very end, when a key is pressed just as it quits
- On Linux, a video or a sound of the app did not play when its file stood in `src`, in `<source>` or in `new Audio()`. Now it [plays as on macOS and Windows](in-the-window.md#videos-and-sounds-on-linux)

**Changed:**

- On Windows, a large video or sound of the app begins to play and jumps to another place at once, and takes far less memory. All of the file from there on was read into memory first

## 0.2.0-alpha.4

30 December 2026

**Fixed:**

- While you develop on Windows, the build after you save [your Rust](rust.md) no longer stops now and then with `EPERM`

## 0.2.0-alpha.3

30 December 2026

**Fixed:**

- With [MSW](testing.md#without-your-server-with-msw) (Mock Service Worker) in the page, what okeru asks of the window, such as to choose a file, no longer goes through MSW

## 0.2.0-alpha.2

30 December 2026

**Added:**

- [⌘F and Ctrl+F](in-the-window.md#find-in-the-page) look for a word in the page, as in a browser, with nothing to set. A page that takes the key itself keeps it. In a menu it is `role: 'find'`
- [Functions in Rust](rust.md) that the page calls like its own, with their types: name the folder of your crate in the option `helper`, and import them from `@okeru/helper`. Bytes and streams go both ways, and Rust can call functions of the page. It is built with the app, and again as you save. `callHelper()` and programs in other languages work as before
- [Rust for the page](../pwa/rust.md) is built to WebAssembly with the app, as in `@okeru/pwa`. It can call your functions in Rust outside of the page, and they can call it
- [`writeFile()` takes a `ReadableStream`](disk.md#write-bit-by-bit) and writes what comes bit by bit, also a file that is larger than the memory

**Fixed:**

- On Linux, `Notification.permission` stayed `'default'` in an app with `--allow notifications` until it called `requestPermission()`. It is `'granted'` from the start now
- On Linux, the keys of the menu did nothing in an app that draws its own title bar
- On Windows, the page got no keys after the search bar was closed, until the person clicked into it
- [Updates](updates.md): once a version could not be put in, `within` and `reload` did nothing more until the app was opened again. Now they go on when a version comes that is newer still, and try the same one again after a day
- On Linux, `pasteIntoOtherApp()` right after `showWindow()` sometimes pasted nothing on a busy computer

## 0.2.0-alpha.1

30 December 2026

What an app such as an editor needs: files by path, tabs that become windows, a title bar of your own, updates by itself, and more of what the system can do. Nothing of it is on until you ask for it, and most of it has to be named with `--allow` ([the list](permissions.md)).

**Security:**

- All of [0.1.1](#011) is in this version. If you do not want an alpha version, take 0.1.1

**You may have to change:**

- Say where the page may connect to with [`connect`](connect.md). Without it, the page has only the files of the app. **If your app speaks to a server, or takes a picture or a font from another site, you have to [add it](connect.md#coming-from-010)**, such as `connect: ['https://api.example.com']`
- On a Mac, apps are for Apple silicon only. The option `mac` is gone, also on the command line: with `x64` the app is not made, and `arm64` can stay or go. If you need Macs with Intel, take 0.1.1. The app for macOS is smaller for it
- On Windows, a handle of `showDirectoryPicker()` can no longer be kept in IndexedDB or sent with `postMessage()`. To open the last folder again, use [`remember`](disk.md#open-the-last-folder-again)

**Added, for whoever makes the app:**

- **The code of a web app with `@okeru/pwa` also runs in the window.** `@okeru/webview/page` has all functions of the page that `@okeru/pwa` has, so one import is enough
- [A picture and a title are enough](install.md#what-the-build-has-to-have) for an app: with `public/icon.png` and the `<title>` of the page, no manifest is needed. The folder of the build is found by itself. As in `@okeru/pwa`, there are the options `icon`, `manifest` and `root`
- The icon can be made of an SVG, WebP, AVIF, JPEG or GIF too, such as `public/icon.svg`. With both an SVG and a PNG, the SVG is taken, unless the option `icon` names the other
- The options can also be in [`okeru.config.toml`](api/config.md). With the place of the schema on its first line, the editor offers the options, explains them and marks mistakes while you write
- **The page changes as you write it.** `bunx @okeru/webview dev` runs your Vite and shows the page in the window of the app, with files, menus and all that a browser does not have. What you save is there at once. See [Development](developing.md)
- `okeru-webview installer --sign` [signs your app and its installer](signing.md), and on a Mac has Apple notarize it. `okeru-webview signing` tells you the next step in getting the certificates. Without `--sign`, nothing changes
- `okeru-webview installer --store` makes [a package for the Microsoft Store](store.md) (`.msix`). The Store signs it, so you need no certificate
- `app.choose()` of [the tests](testing.md) takes a folder too

**Added, the app itself:**

- [Updates](updates.md): `startPwa()`, the same call as in `@okeru/pwa`, updates the app itself when it runs in the window. With the option `update`, it looks for a new version, downloads it and changes to it. It takes only what was signed with your key. A `.deb` of such an app needs `curl` and `ca-certificates`
- [Code of your own](helper.md): a program that you have written comes with the app, and the page calls it with `callHelper()`
- [Commands and a terminal](commands.md): a page can run the programs of the computer, or show a terminal in the app. Read there [about safety](commands.md#safety) first: with it, code in the page can do nearly all that the person can
- [Links that open the app](links.md), such as `notes://item/3`, and [a command for the terminal](command.md), such as `notes .`
- [`notify()`](notifications.md), as in a browser: a notification with a picture and buttons, also at a time that you say (`at`). A press opens a page of the app, and `closeNotice(tag)` takes one back
- [Notifications from your server](notifications.md#from-a-server) reach a window too, with `startPush({ server, headers })`, `renewPush({ headers })` and `stopPush()`. It is the same server as for browsers. The app asks it while it runs, and what was sent while it was closed is shown when it opens
- [After a crash or a hang](recovery.md), the window brings the page back. `whyReloaded()` says what happened. There is nothing to turn on
- [A log of errors](error-log.md): with `errorLog`, errors and crashes of the app stay in a file on the computer of the person, and `showErrorLog()` opens the folder with it. okeru sends it nowhere

**Added, windows and menus:**

- [The size and place of a window](window-and-icon.md) can be read and changed, and each page has its own that is kept. A window can stay in front of all others, or be seen through
- [A number and a bar on the icon](window-and-icon.md#a-number-and-a-bar-on-the-icon)
- [A title bar of your own](title-bar.md), as with an installed web app
- [The files that were opened last](files.md#files-that-were-opened-last) are in the menu of the icon, for an app that opens files
- [Tabs that become windows](tabs.md): windows can be opened with data, and send data to each other. On a Mac, `clickThrough` gives the page also the click that brings its window to the front
- [What happens when the window is closed](closing.md): the app can stay in the Dock or the tray
- [The right-click menu](menus.md#the-right-click-menu) of the system in the page, entries in [the menu of the icon](icon-menu.md), and in [that of a file](files.md#in-the-menu-of-a-file)
- [A background for dark mode](install.md), which is there before the page is

**Added, files, network and the person's data:**

- [Files and folders by path](disk.md), also hearing of changes. Read there first what a mistake in the page can then do
- [`appFetch()`](fetch.md), which CORS does not stop, for the servers that you name in `connect`
- [Other sites](connect.md#other-sites-in-a-window-of-the-app) that stand in `sites` open in a window of the app, without the functions of okeru
- [Passwords and tokens](secrets.md) in the place that the system has for them. A value can be given out [only after the person was verified](secrets.md#only-for-the-person-at-the-computer)
- [`verifyPerson()`](verify.md) asks with Touch ID or Windows Hello who is there
- [Pasting into other apps](paste.md). On a Mac, [the steps to allow it](paste.md#the-steps-beside-the-settings) stand beside the system's settings. `openSettings()` opens the settings for the other permissions
- [Recording](recording.md) the camera, the microphone and the screen, with what browsers have. A `.deb` brings what Linux needs for it. An app without `--allow screen` can no longer share the screen on macOS and Windows either

**Added, the computer:**

- [The system, its name and addresses, how busy it is, and which apps are open](computer.md)
- [Devices](devices.md) on the network, on USB and on Bluetooth
- [The battery, sleep and being away](power.md), and [all screens](display.md)
- [`preventSleep()`](awake.md) keeps the computer or the screen awake
- [`checkShortcut()`](shortcuts.md#is-a-key-free) says whether a key is free
- [Several threads in one memory](wasm.md#several-threads-in-one-memory) for WebAssembly

**Changed:**

- Large files are read faster on Linux and Windows. Nothing changes in your code

**Fixed:**

- What a page writes to `localStorage` in `pagehide`, just as its window closes, is kept. Before, it was often lost
- On Windows, an app that is opened again while it runs no longer runs twice
- On Windows, when another version of the app is open and the new one cannot start, it says so and asks to close the other. Before, nothing was shown
- An app that is opened with a folder gets a handle of a folder. Before, it was one of a file
- When a file has changed since it was read, in another window or app, [saving asks first](files.md#the-same-file-in-two-windows)
- On Linux, the menu bar can be read on a dark `background_color`

**Not tried yet:** this is an alpha version. Notifications on macOS were seen by hand on one Mac, for the automatic tests cannot allow them. [What has been tried](introduction.md#what-has-been-tried) has the list.

## 0.1.1

30 December 2026

This version is about security, and changes nothing else. If your app is out there, on any system, make it again with this version. There is nothing in your code that you have to change.

**Security:**

- On macOS and Linux, the window is stricter about which address is a page of the app. Only such a page can use what `@okeru/webview` adds
- On Windows, what a page asks of its window is safer when another window opens

**Good to know:** on Windows, close the old version of your app before you open the new one from another folder. The new one does not open otherwise.

## 0.1.0

30 December 2026

The first full release. Coming from 0.1.0-alpha.9, there is nothing you have to change. If you come from 0.1.0-alpha.7 or older, the version of your app has to begin with a number: `1.2.3`, not `v1.2.3`.

`bun add -d @okeru/webview` gives you this version. Names may still change before 1.0.0, but only in a version such as 0.2.0, which is not taken by itself when `package.json` says `^0.1.0`.

**Added:**

- The options can be in [`okeru.config.ts`](api/config.md). `okeru-webview` and `okeru-webview installer` then need nothing more
- [A plugin of Vite](api/config.md#with-vite), `webview()` of `@okeru/webview/vite`, makes the app at the end of the build

**Fixed:**

- On Linux, the dialogs to [open and save files](files.md) and to choose a folder have a title in the language of the system. Before, it was always English
- On Linux, [`alert()` and `confirm()`](in-the-window.md) have the name of the app as their title, and buttons in the language of the system. Before, the title was the address of the page, and on Ubuntu the buttons were in English

**Not tried yet:** Macs with Intel, a real camera and microphone, notifications on macOS, a real login, an app that is signed with a real certificate, and other Linux systems than Ubuntu. [What has been tried](introduction.md#what-has-been-tried) has the whole list.

## 0.1.0-alpha.9

29 December 2026

Nothing changed in `@okeru/webview`. This version is about `@okeru/pwa`.

## 0.1.0-alpha.8

29 December 2026

**You may have to change:**

- The version has to begin with a number. If yours is `v1.2.3`, in `--app-version`, `version` or `package.json`, write `1.2.3`. The app is not made otherwise

**Changed:**

- An option that is wrong stops the app from being made, before anything is written, and the message says which one and why. A name that is not known is only pointed out
- What is wrong in the manifest, such as an impossible file extension, is left out, and the message says so
- `setMenu()` and `setTray()` throw a `TypeError` for a `role` that does not exist. Before, the entry was there and could not be clicked
- An `okeru.json` of another form is refused, and you are told to make the app again

**Fixed:**

- On Windows, a window that was closed while it was minimized opens at the place and in the size it had before

## 0.1.0-alpha.7

29 December 2026

Nothing changed in `@okeru/webview`. This version is about `@okeru/pwa`.

## 0.1.0-alpha.6

27 December 2026

Nothing changed in `@okeru/webview`. This version is about `@okeru/pwa`.

## 0.1.0-alpha.5

27 December 2026

**Fixed:**

- On macOS, the whole app could end when one of its windows was closed. This was rare
- On macOS, making a `.dmg` failed now and then

## 0.1.0-alpha.4

27 December 2026

The first version of `@okeru/webview`.

**Added:**

- [Make an app](install.md) of a built web app, for macOS, Windows and Linux
- [Installers](installer.md): `.dmg`, `.pkg`, `-setup.exe` and `.deb`
- [Files and folders](files.md) that the person chose
- [What an app has to ask for](permissions.md): notifications, the clipboard, the camera, the microphone, the screen and the place
- [Menus](menus.md), [the tray](tray.md), [keys that work everywhere](shortcuts.md) and [opening at login](login.md)
- [Tests](testing.md) that use the app in its real window
