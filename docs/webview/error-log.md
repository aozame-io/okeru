# Error log

okeru can write the errors and crashes of an app that you have handed out into a text file on the person's computer. When they send
you that file, you can look into problems that you cannot reproduce. okeru itself never sends the log anywhere.

## Turn it on

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: { id: 'io.example.app', errorLog: true },
});
```

On the command line, it is `--error-log`. An app without it writes nothing down.

## Have it sent to you

`showErrorLog()` shows the file in the Finder, in Explorer or in the file manager. Call it from a menu or a button such as "Report a
problem", and say where to send the file:

```ts
import { showErrorLog } from '@okeru/webview/page';

const button = document.querySelector<HTMLButtonElement>('#report')!;
const guide = document.querySelector<HTMLElement>('#guide')!;

button.addEventListener('click', async () => {
  const isShown = await showErrorLog();
  guide.textContent = isShown
    ? 'Please send errors.log, which is shown now, to support@example.com.'
    : 'No errors have been recorded.';
});
```

When there is no log yet, it opens nothing and gives `false`, as it does in a browser. In an app without `errorLog` it fails with a
`NotAllowedError`.

When the app does not open, ask for the file at this place. `io.example.app` stands for the `id` of your app:

| System  | Where the log is                                          |
| ------- | --------------------------------------------------------- |
| macOS   | `~/Library/Application Support/io.example.app/errors.log` |
| Windows | `%LOCALAPPDATA%\io.example.app\errors.log`                |
| Linux   | `~/.local/share/io.example.app/errors.log`                |

## What is recorded

| What happened                                                  | What is recorded                                                             |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| An error or a rejected promise in the page that nothing caught | the name and message of the error, where it was (the stack), and its `cause` |
| The page [crashed or stopped responding](recovery.md)          | that it did, and whether the person reloaded a page that did not respond     |
| The [helper](helper.md) crashed, failed or did not open        | the exit code or why it did not open, and where a helper in Rust panicked    |
| An error or a panic in the program of the window               | the message of the error, or where the panic was                             |
| The app did not end in the usual way                           | only that, the next time the app opens                                       |

Each record has the time (UTC), the version of the app, and the versions of the system and the web view:

```text
[2026-12-30T02:21:58Z] An error in the page
  Notes 1.2.3, macOS 27.3 arm64, web view 622.1.2
  TypeError: undefined is not an object (evaluating 'note.title')
    save@/assets/index-B9cUXrZ.js:3:1482
```

When your build minifies the code, the line and column are those of the minified code. Keep the source maps of each version that you
hand out, so that you can find the place in your own code.

### Record errors that you catch

Errors that you catch with `try` and `catch`, or that your framework catches, are not recorded. To record one, pass it to
[`reportError()`](https://developer.mozilla.org/docs/Web/API/Window/reportError), which is part of the web:

```ts
try {
  localStorage.setItem('theme', 'dark');
} catch (error) {
  reportError(error);
}
```

The other way round, an error is not recorded when you call `preventDefault()` in its `error` or `unhandledrejection` event.

## What is left out

So that nothing about the person gets into the log by accident, okeru leaves out:

- Whatever stands between double quotes (`"`) in a message. Errors such as those of `JSON.parse()` quote a part of the data there. It
  becomes `"…"`
- The domain of a URL, and everything from `?` or `#` on
- The path of the home folder, as it has the name of the person in it. It becomes `~`
- What is in a value that was thrown and is not an error. Only a string is recorded
- The output of the console and of the helper, except for the place where a helper in Rust panicked
- Errors of other sites in an iframe. Other sites cannot read or write the log either

**The messages of your own errors are recorded as you wrote them, apart from what is replaced above.** Do not put passwords or what the person has typed into them. The
name of a file, for example, is recorded unless it stands between double quotes.

## Size and age

- Records older than 30 days are removed when the app opens
- When the file grows beyond 256 KB, the oldest records are removed until half of that is left
- The same error is recorded once for as long as the page is open, and at most 50 different ones each time the page is opened

## Limits

- An app has also not ended in the usual way when the person ended it in the Task Manager or the like. On Windows, this is recorded
  after a power cut, too
- Errors in a web worker are not recorded. Take them from the `error` event of the worker and pass them to `reportError()`
- When the web view does not tell the page what an error was, only `Script error.` is recorded
- [The window for developing](developing.md) writes the log too, but does not record that the app did not end in the usual way
