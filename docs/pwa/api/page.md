# In the page

All of these come from `@okeru/pwa`, and do nothing while a server draws the page.

`startPwa({ every, within, reload, worker, texts })` starts the service worker. Every call returns the same thing, and only the options of the first one count. `every` and `within` are in minutes, and are explained
with `reload` in [Updates](../updates.md). `texts` is what okeru says to people, [in many languages](../languages.md#the-steps-to-install-it), and those of a later call are added. If you changed
the name with the option `worker`, say its address here too, such as `startPwa({ worker: '/worker.js' })`. Never change
that name after you published: people who have been there keep the old one.

| Of `startPwa()`       | What it is                                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| `get()`               | `{ canInstall, way, installed, ready, version, until, online, copied }`                                    |
| `subscribe(listener)` | calls the listener now and on every change, and returns the way to stop                                    |
| `install()`           | has the browser ask whether to [install](../install-button.md) the app, or shows how. Gives whether it was |
| `update()`            | reloads into the [new version](../updates.md)                                                              |
| `forget()`            | removes what is kept [about a person](../signing-in.md)                                                    |

`version` is the number of the new version. Only [an app with a window of its own](../../webview/updates.md) knows it: in a browser it is `undefined`.

`online` is what the browser says in `navigator.onLine`, which can be `true` without a working network.

| Function                                        | What it does                                                                                                                                                                       |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `outbox()`                                      | [what waits to be sent](../sending.md#show-what-waits): `get`, `subscribe`, `read`, `send`, `drop`                                                                                 |
| `onChanged(listener)`                           | tells that a kept answer [has changed](../api-answers.md)                                                                                                                          |
| `onReceived(listener)`                          | gives [what other apps share](../sharing.md), and opened files                                                                                                                     |
| `notify({ title, body, open })`                 | shows a [notification](../notifications.md#from-the-page) while the app is open                                                                                                    |
| `closeNotice(tag)`                              | takes away the notifications with this `tag`                                                                                                                                       |
| `canPush()`                                     | whether this browser can get notifications from a server                                                                                                                           |
| `startPush({ server, headers })`                | asks for them, and signs the device up at the server. Gives the [state](../notifications.md#2-a-button-in-the-page). With a public key instead, it gives what the server needs     |
| `renewPush({ headers })`                        | gives the state without asking, and tells the server the address of today                                                                                                          |
| `stopPush()`                                    | ends them, and tells the server                                                                                                                                                    |
| `keepAwake({ onChange })`                       | [keeps the screen on](../keep-awake.md)                                                                                                                                            |
| `every(pause, task, { first, retry, timeout })` | does something [again and again](../always-open.md), by the clock: `now`, `stop`. All times are in milliseconds                                                                    |
| `createTask((signal, ...given) => result)`      | keeps the state of long work, `{ isRunning, value, error }`, to [show in any framework](../../webview/rust.md#show-it-with-react-vue-or-svelte): `get`, `subscribe`, `run`, `stop` |
| `toggleFullscreen()`                            | shows the page [over the whole screen](../always-open.md#over-the-whole-screen), or ends that                                                                                      |
| `openedAsApp()`                                 | whether the page was [opened from its icon](../always-open.md#opened-as-an-app-or-in-a-browser)                                                                                    |
| `storageState()`                                | [how much is stored](../always-open.md#room-on-the-device): `usage`, `quota`, `persisted`                                                                                          |
| `askPersist()`                                  | asks the browser not to clear it                                                                                                                                                   |
