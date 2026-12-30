# What works in the window

There are no functions of its own to learn. What an installed web app has in Chrome and Edge is there under the same
name, also where the web view of the system does not have it:

| The page uses                                                                  | The window                                                                                                                |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `showOpenFilePicker()`, `showSaveFilePicker()`                                 | shows the file dialog of the system                                                                                       |
| `getFile()`, `createWritable()` of a file                                      | reads and writes the file that was chosen, also at a place in it (`seek`, `truncate`, `keepExistingData`)                 |
| `showDirectoryPicker()`                                                        | gives the folder that the person chose, with all that lies in it, to read and to write                                    |
| `launchQueue`                                                                  | hands over the files that the app was opened with, or [a link that opens the app](links.md)                               |
| `beforeunload`                                                                 | asks before it closes, when something would be lost                                                                       |
| `pagehide`                                                                     | tells the page that its window closes. What it puts into `localStorage` then is kept                                      |
| a link with `download` to a `blob:` or `data:` address                         | asks where to save it                                                                                                     |
| `document.title`                                                               | shows it as the title of the window                                                                                       |
| `window.open()` and `target="_blank"` to a page of the app, when it is clicked | opens it in another window                                                                                                |
| `window.close()`                                                               | closes it, and asks as above                                                                                              |
| `alert()`, `confirm()`, `print()`                                              | are there on macOS too, whose web view lacks them                                                                         |
| `resizeTo()`, `moveTo()`, `requestFullscreen()`                                | [change the window](window-and-icon.md)                                                                                   |
| an `<iframe>` with another site                                                | shows it, when it stands in [`connect`](connect.md#pages-of-other-sites-in-an-iframe)                                     |
| a link to another site                                                         | opens it in the browser, or in [a window of its own](connect.md#other-sites-in-a-window-of-the-app) for a site in `sites` |
| a video or a sound of the app                                                  | reads only the part that is played                                                                                        |

The window opens where it was closed, in the same size.

Files that are chosen with `<input type="file">` or dropped on the window (`drop`) arrive as they do in a browser. Put them into a
`FormData` and send them to your server with `fetch()`, or with `XMLHttpRequest` to show how far it has come. Four things to know:

- Your server has to stand in [`connect`](connect.md)
- They come from `app://localhost` (`http://app.localhost` on Windows). Your server has to allow that origin (CORS), or the page uses [`appFetch()`](fetch.md)
- Sending a `<form action="https://…">` would take the window to another site, so it does not work. Use `fetch()`
- A dropped file can only be read. To write into the same file, let the person choose it with `showOpenFilePicker()`

A page can only touch the files that the person chose or opened the app with. It never learns where they are. Only an app made with [`files`](disk.md) gets their paths, and the folders that you name.
