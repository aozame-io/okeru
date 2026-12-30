# What's new

What changed for `@okeru/webview`, newest first. Both packages get the same version at the same time. For the other one, see [What's new in @okeru/pwa](../pwa/whats-new.md). `npx @okeru/webview --version` says which one you have.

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

`npm install -D @okeru/webview` gives you this version. Names may still change before 1.0.0, but only in a version such as 0.2.0, which npm does not take by itself when `package.json` says `^0.1.0`.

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
