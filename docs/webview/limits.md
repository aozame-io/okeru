# Limitations

The window shows a folder of files, and gives the page what the person has chosen. These things are left out on purpose, or are not there yet.

- **A service worker.** There is none in the window, and none is needed: every file is on the computer. For new versions of
  the app there are [updates](updates.md)
- **An app that a server draws.** Only what is in the folder is shown
- **A path before your files.** Build for `/`, not for `/my-app/`
- **Updates everywhere.** Apps can [update themselves](updates.md), but not all: on macOS not those installed for everyone, and on
  Linux only those from the `.deb`, with a password each time
- **Macs with Intel.** The app runs on Macs with Apple silicon only
- **Passkeys of your server.** They belong to its domain, and the page is not there. [Sign in through the browser](signing-in.md), or ask [who is at the computer](verify.md)
- **Cookies of your server.** They are those of another site here. Use [a token](signing-in.md)
- **The same look everywhere.** Each system shows the page with its own web view, WebKit on macOS and Linux and Chromium on Windows. Try the app [on all three](three-systems.md)
- **Files that nobody chose.** The app does not reach them unless you [name the folders](disk.md#what-the-app-can-reach) that it needs
- `prompt()` on macOS. Nobody has needed it yet. [Say so](https://github.com/aozame-io/okeru/issues) if you do
- On macOS, logging out stops at the app, which closes when nothing would be lost, and else asks. Then log out again
