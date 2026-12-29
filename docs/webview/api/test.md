# In a test

`open()` of `@okeru/webview/test` opens a copy of the app in its real window. [Test your app](../testing.md) has an example.

| Option of `open()` | Left out | What it is                                              |
| ------------------ | -------- | ------------------------------------------------------- |
| `app`              |          | what `pack()` or the command made, such as `native`     |
| `files`            | `[]`     | files to open the app with, each in a window of its own |
| `env`              | `{}`     | variables of the environment                            |
| `timeout`          | 30000    | how long a window may take to be there, in milliseconds |

| Of the app         | What it does                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `window()`         | gives the next window that the test has not had yet. The first time, it is the first one                      |
| `choose(...paths)` | what the person chooses in the next dialog for files, for a folder or to save a file. Without it, they cancel |
| `ended`            | a promise of the exit code. It is `null` when the test ended the app                                          |
| `close()`          | ends the app and removes the copy. `await using` does it by itself                                            |

| Of a window                | What it does                                                                           |
| -------------------------- | -------------------------------------------------------------------------------------- |
| `click(selector)`          | clicks on it                                                                           |
| `fill(selector, text)`     | writes into a field, or chooses in a `<select>`                                        |
| `press(key)`               | presses a key such as `Enter` where the page has its focus                             |
| `text(selector, has)`      | gives what is written there, once it has `has` in it                                   |
| `answer(...answers)`       | what the person says to the next `confirm()` and `prompt()`. Without it, they cancel   |
| `said()`                   | what `alert()`, `confirm()` and `prompt()` have said since the last time               |
| `evaluate(task, ...given)` | runs the function in the page. It sees only what it is given, and both ways go as JSON |

What takes a selector waits for that part, for up to 10 seconds.
