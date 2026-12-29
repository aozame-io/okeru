# What does not work

The window shows a folder of files, and gives the page what the person has chosen. These things are left out on purpose, or are not there yet.

- **A service worker.** There is none in the window, and none is needed: every file is on the computer. The new version of
  an app is a new download
- **An app that a server draws.** Only what is in the folder is shown
- **A path before your files.** Build for `/`, not for `/my-app/`
- **Updates by themselves.** A program that replaces itself has to be sure who made the new one, which takes keys that you keep
  safe. As long as okeru cannot do that well, it does not do it. Your app can ask your server for the newest version, and link to it
- **Running commands, and files that nobody chose.** A mistake in the page would then be a way into the whole computer. The person
  chooses a file or a folder, and the page has that. For one thing that you need, put [a program of your own](helper.md) into the app
- `prompt()` on macOS, and frames that show other sites. Nobody has needed them yet. [Say so](https://github.com/aozame-io/okeru/issues) if you do
- On macOS, logging out stops at the app, which closes when nothing would be lost, and else asks. Then log out again
