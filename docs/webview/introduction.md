# Introduction

`@okeru/webview` makes a built web app an app that opens in a window of its own, on macOS, Windows and Linux. Nobody has to install it from a browser. The pages are shown by the web view that the system already has, so no browser is packed with the app, and the window itself is about 3 MB. You need no Rust, and a [settings file](api/config.md) only if you want one.

![A household budget made with okeru, in a window of its own on Linux](../images/window.png)

If your app is fine in a browser, you do not need this: [`@okeru/pwa`](../pwa/index.md) lets people install it from there, and updates reach them by themselves. A window of its own is for an app that you hand out as a file.

The page has what an installed web app has in Chrome and Edge, under the same names. Beyond that there are menus, the tray, keys that work everywhere, opening at login, and [commands and terminals](commands.md).

## Where to go next

| Page                              | What you learn                                          |
| --------------------------------- | ------------------------------------------------------- |
| [Install](install.md)             | add it to a project that you have                       |
| [Your first app](first-app.md)    | make a small app, open it, and make an installer for it |
| [In the window](in-the-window.md) | what the page can use, and what differs from a browser  |
| [What does not work](limits.md)   | see whether it fits your app before you begin           |
| [Make an installer](installer.md) | `.dmg`, `-setup.exe` and `.deb`                         |
| [Sign the app](signing.md)        | what to do before you hand it to others                 |
| [Updates](updates.md)             | let the app get its new versions by itself              |

## What you need

- Bun, or Node 22.12 or later
- A build that writes a folder with an `index.html`, made to be served at `/`
- For each system, a computer with that system, such as one [in CI](three-systems.md)

The people who use the app need this:

| System  | Needs                                                                                               |
| ------- | --------------------------------------------------------------------------------------------------- |
| macOS   | 11 or later, on a Mac with Apple silicon (M1 or later). Macs with Intel are not supported           |
| Windows | the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Windows 11 has it |
| Linux   | WebKitGTK 4.1 (`libwebkit2gtk-4.1-0` on Ubuntu and Debian), and glibc 2.35 or later                 |

## What has been tried

Before a version goes to npm, a small app is made on Windows and Linux (x64 and arm64), and these things are done with it. On macOS (Apple silicon), this is done from the first beta on: for an alpha, the window is only built there. When the window is the same as in the version before, this is not repeated. On Linux, this happens on every change to the window too.

- It reads and writes files, and is used with the keys: the file dialogs, `confirm()`, closing with something unsaved
- Files are chosen, or dropped with the mouse, and sent to a server
- It is installed and removed
- It is installed, [updates itself](updates.md) twice, and is given versions that were changed or signed with another key, which it has to refuse
- It opens a folder and uses the clipboard, and on Windows and Linux the notifications. An app that did not ask for these is refused
- An entry of a menu and of the tray is clicked, a key is pressed while the window is hidden, and the app puts itself into the login and out again
- It keeps the computer awake, and the system is asked whether it does so, also after the app was killed. On Linux, small programs stand in for GNOME and KDE
- It reads the battery, the screens and for how long nobody has touched the computer. An app that did not ask for these is refused. On Linux it is also told of sleep, by a small program in the place of systemd
- It puts a secret into the place of the system, and has it again after it was opened anew. An app that did not ask for this is refused, and so is every app on a Linux without a keyring
- The page calls [a program](helper.md) that comes with the app
- Speak to a server that allows no other site, with [`appFetch()`](fetch.md). Addresses that are not written down, a redirect to one, and a certificate that nobody has signed are refused
- The page loads and sends only where [`connect`](connect.md) lets it. A page of another site in an `<iframe>` tries to get at the app, the clipboard and the microphone, and gets nothing
- The [way to test an app](testing.md) is used on another small app
- The start and a file of 64 MB are timed, and have a limit
- On Linux, a camera and a microphone that are not real are [recorded and saved](recording.md#what-has-been-tried). An app that did not ask for them is refused

**Not tried yet:** a real camera and microphone, a press on a notification while the app runs on macOS (the rest of the notifications there was tried by hand, on one Mac), a real login, a computer that really goes to sleep, a real battery, more than one screen, the picture of `getDisplayMedia()`, asking for [pasting into other apps](paste.md) on macOS and all of it on macOS 27.3 and newer, an app that is signed with a real certificate, an update of an app that was installed for everyone on Windows, and other Linux systems than Ubuntu.
