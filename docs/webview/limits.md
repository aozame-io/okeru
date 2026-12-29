# What does not work

The window shows a folder of files, and gives the page what the person has chosen. These things are left out on purpose, or are not there yet.

- **A service worker.** There is none in the window, and none is needed: every file is on the computer. For new versions of
  the app there are [updates](updates.md)
- **An app that a server draws.** Only what is in the folder is shown
- **A path before your files.** Build for `/`, not for `/my-app/`
- **Updates everywhere.** Apps can [update themselves](updates.md), but not all: on macOS not those installed for everyone, and on
  Linux only those from the `.deb`, with a password each time
- **Running commands.** A mistake in the page would then be a way into the whole computer. For one thing that you need, put
  [a program of your own](helper.md) into the app
- **Files that nobody chose.** The app does not reach them unless you [name the folders](disk.md#what-the-app-can-reach) that it needs
- `prompt()` on macOS, and frames that show other sites. Nobody has needed them yet. [Say so](https://github.com/aozame-io/okeru/issues) if you do
- On macOS, logging out stops at the app, which closes when nothing would be lost, and else asks. Then log out again
