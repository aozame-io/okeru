# In the page

All of these come from `@okeru/pwa`, and do nothing while a server draws the page.

| Function                                                  | What it does                                                                                                                                                                       |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`startPwa(options)`](#startpwa)                          | starts the service worker. Its object says whether the app can be [installed](../install-button.md) or [updated](../updates.md): `get`, `subscribe`, `install`, `update`, `forget` |
| [`outbox()`](#outbox)                                     | [what waits to be sent](../sending.md#show-what-waits): `get`, `subscribe`, `read`, `send`, `drop`                                                                                 |
| [`onChanged(listener)`](#onchanged)                       | tells that a kept answer [has changed](../api-answers.md)                                                                                                                          |
| [`onReceived(listener)`](#onreceived)                     | gives [what other apps share](../sharing.md), and opened files                                                                                                                     |
| [`notify({ title, body, open })`](#notify)                | shows a [notification](../notifications.md#from-the-page) while the app is open                                                                                                    |
| [`closeNotice(tag)`](#closenotice)                        | takes away the notifications with this `tag`                                                                                                                                       |
| [`canPush()`](#canpush)                                   | whether this browser can get notifications from a server                                                                                                                           |
| [`startPush({ server, headers })`](#startpush)            | asks for them, and signs the device up at the server. Gives the [state](../notifications.md#2-a-button-in-the-page). With a public key instead, it gives what the server needs     |
| [`renewPush({ headers })`](#renewpush)                    | gives the state without asking, and tells the server the address of today                                                                                                          |
| [`stopPush()`](#stoppush)                                 | ends them, and tells the server                                                                                                                                                    |
| [`keepAwake({ onChange })`](#keepawake)                   | [keeps the screen on](../keep-awake.md)                                                                                                                                            |
| [`every(pause, task, { first, retry, timeout })`](#every) | does something [again and again](../always-open.md), by the clock: `now`, `stop`. All times are in milliseconds                                                                    |
| [`createTask((signal, ...given) => result)`](#createtask) | keeps the state of long work, `{ isRunning, value, error }`, to [show in any framework](../../webview/rust.md#show-it-with-react-vue-or-svelte): `get`, `subscribe`, `run`, `stop` |
| [`toggleFullscreen()`](#togglefullscreen)                 | shows the page [over the whole screen](../always-open.md#over-the-whole-screen), or ends that                                                                                      |
| [`openedAsApp()`](#openedasapp)                           | whether the page was [opened from its icon](../always-open.md#opened-as-an-app-or-in-a-browser)                                                                                    |
| [`storageState()`](#storagestate)                         | [how much is stored](../always-open.md#room-on-the-device): `usage`, `quota`, `persisted`                                                                                          |
| [`askPersist()`](#askpersist)                             | asks the browser not to clear it                                                                                                                                                   |

The types, what holds when something is left out, and an example of each are below.

## Start

### `startPwa()`

```typescript
function startPwa(options?: PwaOptions): Pwa;

type PwaOptions = {
  worker?: string;
  every?: number;
  reload?: () => boolean | Promise<boolean>;
  within?: number;
  texts?: PwaTexts;
};

type PwaTexts = {
  addToHomeScreen?: Localized;
  addToHomeScreenSteps?: Localized;
  addToDock?: Localized;
  addToDockSteps?: Localized;
  openInBrowser?: Localized;
  openInBrowserSteps?: Localized;
  close?: Localized;
};

type Localized = string | Readonly<Record<string, string>>;

type Pwa = {
  get: () => PwaState;
  subscribe: (listener: (state: PwaState) => void) => () => void;
  update: () => void;
  install: () => Promise<boolean>;
  forget: () => Promise<void>;
};

type PwaState = {
  canInstall: boolean;
  way: 'prompt' | 'ios' | 'mac' | 'browser' | undefined;
  installed: boolean;
  ready: boolean;
  version: string | undefined;
  until: Date | undefined;
  online: boolean;
  copied: Date | undefined;
};
```

Starts the service worker, and in [a window of `@okeru/webview`](../../webview/updates.md) the updates of the app. Call it once, early. Every call returns the same thing, and only the options of the first one count. A later call that brings others says so in the console. Only `texts` are added.

| Of `options` | What it is                                                                                                                                                                         | When left out                                     |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `every`      | minutes between [looks for a new version](../updates.md#when-it-looks) while the page is open. With `0` it only looks when somebody opens the page or comes back to it             | `60`                                              |
| `within`     | minutes until the page [reloads by itself](../updates.md#set-a-limit) into a new version, counted from when it found it. At least `1`                                              | no limit                                          |
| `reload`     | is asked every 5 seconds once a new version is here. With `true` [the page is reloaded](../updates.md#a-screen-nobody-reloads), and what was not saved is lost. May give a promise | the page is not reloaded, unless `within` says so |
| `worker`     | the address of the service worker, such as `/worker.js`, if you changed its name with the option `worker` of the build                                                             | the `sw.js` beside the manifest                   |
| `texts`      | [what `install()` shows](../languages.md#the-steps-to-install-it), each as one text (`Localized`) for everyone or one for each language                                            | in Japanese or English                            |

> [!WARNING]
> Never change the name of the service worker after you published: people who have been there keep the old one.

| Of `texts`                                | Where it is shown                                    |
| ----------------------------------------- | ---------------------------------------------------- |
| `addToHomeScreen`, `addToHomeScreenSteps` | on an iPhone and an iPad                             |
| `addToDock`, `addToDockSteps`             | in Safari on a Mac                                   |
| `openInBrowser`, `openInBrowserSteps`     | in an app that cannot install anything, such as LINE |
| `close`                                   | on the button under the steps                        |

`startPwa()` throws no error when the service worker does not start. It says so in the console, and the app goes on as a page that needs the network.

It returns an object with these:

| Of what it returns    | What it does                                                                                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get()`               | gives the state as it is now                                                                                                                                           |
| `subscribe(listener)` | calls the listener now and on every change, and returns the way to stop                                                                                                |
| `install()`           | has the browser ask whether to [install](../install-button.md) the app, or shows the steps. Gives `true` when the person said yes, and always `false` after the steps  |
| `update()`            | reloads the page into the [new version](../updates.md). In a window of `@okeru/webview` the app opens again as the new version, and nothing happens when there is none |
| `forget()`            | removes what is kept [about a person](../signing-in.md), and what still waits to be sent. Call it when they sign out                                                   |

Call `install()` when a button is pressed. [The browser asks](https://developer.mozilla.org/en-US/docs/Web/API/BeforeInstallPromptEvent/prompt) only after something the person did.

The state has these:

| Of the state | What it is                                                                                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canInstall` | whether to show a [button that installs the app](../install-button.md)                                                                                          |
| `way`        | how it is installed here: `'prompt'` (the browser asks), `'ios'`, `'mac'` or `'browser'` (first open the page in a real browser). `undefined` when it cannot be |
| `installed`  | whether the app runs in a window of its own, or was installed just now                                                                                          |
| `ready`      | whether a [new version](../updates.md) is here                                                                                                                  |
| `version`    | its number. Only [an app with a window of its own](../../webview/updates.md) knows it: in a browser it is `undefined`                                           |
| `until`      | when the page is reloaded at the latest, if you gave `within` and a new version is here                                                                         |
| `online`     | what the browser says in `navigator.onLine`, which can be `true` without a working network                                                                      |
| `copied`     | when this page was made, if it is [a copy from an earlier visit](../server-pages.md). Otherwise `undefined`                                                     |

```ts
import { startPwa } from '@okeru/pwa';

const pwa = startPwa({ every: 30 });
const install = document.querySelector<HTMLButtonElement>('#install')!;
const update = document.querySelector<HTMLButtonElement>('#update')!;

pwa.subscribe(({ canInstall, ready }) => {
  install.hidden = !canInstall;
  update.hidden = !ready;
});
install.addEventListener('click', () => pwa.install());
update.addEventListener('click', () => pwa.update());
```

## Notifications

### `notify()`

```typescript
function notify(message: NotifyOptions): Promise<PushState>;

type NotifyOptions = NoticeMessage & {
  at?: Date;
};

type NoticeMessage = {
  title: string;
  body?: string;
  open?: string;
  icon?: string;
  image?: string;
  badge?: number;
  tag?: string;
  silent?: boolean;
  buttons?: readonly {
    title: string;
    open: string;
  }[];
};

type PushState = 'on' | 'off' | 'refused' | 'install' | 'unsupported';
```

Shows a notification while the app is open, also when it is in the background. When the person was not asked yet, the browser asks first, which it does only right after a press on a button. So call the first `notify()` when a button is pressed.

| Of `message` | What it is                                                                                             | When left out             |
| ------------ | ------------------------------------------------------------------------------------------------------ | ------------------------- |
| `title`      | the title                                                                                              | required                  |
| `body`       | the text                                                                                               | none                      |
| `open`       | the page that a press opens, such as `/inbox`                                                          | the first page of the app |
| `icon`       | a small picture beside the text                                                                        | what the browser shows    |
| `image`      | a large picture. Only Chrome, Edge and their like show it                                              | none                      |
| `badge`      | the number on the icon of the app. `0` takes it away                                                   | the number stays          |
| `tag`        | takes the place of the notification with the same `tag`                                                | none is replaced          |
| `silent`     | `true` makes no sound                                                                                  | as the system does it     |
| `buttons`    | up to two, each with `title` and `open`. Not every browser shows them                                  | none                      |
| `at`         | not before this time. Only in [a window of `@okeru/webview`](../../webview/notifications.md#at-a-time) | now                       |

It gives `'on'` when it is shown. Otherwise it says why not: `'off'` (nobody was asked), `'refused'`, `'install'` (an iPhone or iPad without the app on the Home Screen) or `'unsupported'`, which is also the answer of a browser to an `at` that is still to come.

```ts
import { notify } from '@okeru/pwa';

document.querySelector('#remind')?.addEventListener('click', async () => {
  const state = await notify({ title: 'Tea is ready', open: '/timer', tag: 'tea' });
  if (state !== 'on') console.log(`Not shown: ${state}`);
});
```

### `closeNotice()`

```typescript
function closeNotice(tag: string): Promise<void>;
```

Takes away all notifications with this `tag`, also those that a server has sent. When there is none, nothing happens.

```ts
import { closeNotice } from '@okeru/pwa';

await closeNotice('tea');
```

### `canPush()`

```typescript
function canPush(): boolean;
```

Whether this browser can get notifications from a server. `false` on an iPhone or iPad until the app is on the Home Screen, and in a window of `@okeru/webview`, which gets them [in another way](../../webview/notifications.md). To show a button, take [`renewPush()`](#renewpush), which knows all of these cases.

```ts
import { canPush } from '@okeru/pwa';

console.log(canPush() ? 'Push works here' : 'No push here');
```

### `startPush()`

```typescript
function startPush(options?: PushServer): Promise<PushState>;
function startPush(key: string): Promise<PushSubscriptionJSON | undefined>;

type PushServer = {
  server?: string;
  headers?: Readonly<Record<string, string>>;
};
```

Asks the person for notifications, and signs the device up at your server. Call it when a button is pressed.

| Of `options` | What it is                                                                         | When left out |
| ------------ | ---------------------------------------------------------------------------------- | ------------- |
| `server`     | the address on your server that [`answer()`](../notifications.md#3-the-server) has | `/okeru-push` |
| `headers`    | sent along, such as `authorization`                                                | none          |

It gives the state, one of those of [`notify()`](#notify). When the server does not answer as it should, it fails with an `Error` that says what came back.

With a public VAPID `key` instead, it sends nothing to a server. It gives the subscription, for [a service of somebody else](../notifications.md#with-web-push-or-a-service), or `undefined` when that is not possible or the person said no.

```ts
import { startPush } from '@okeru/pwa';

document.querySelector('#news')?.addEventListener('click', async () => {
  const state = await startPush({ server: '/api/push' });
  if (state === 'refused') console.log('Allow it in the settings of the browser');
});
```

### `renewPush()`

```typescript
function renewPush(options?: RenewOptions): Promise<PushState>;

type RenewOptions = Pick<PushServer, 'headers'>;
```

Gives the state without ever asking the person, and tells the server the address that the device has today, as browsers change it now and then. Call it whenever the app opens. `headers` are as in [`startPush()`](#startpush), and the server is the one that was given there. When that cannot be reached, it says so in the console and does not fail: the address of last time still stands.

```ts
import { renewPush } from '@okeru/pwa';

const state = await renewPush();
document.querySelector<HTMLElement>('#news')!.hidden = state !== 'off';
```

### `stopPush()`

```typescript
function stopPush(): Promise<PushSubscriptionJSON | undefined>;
```

Ends the notifications for this device, and tells the server so. It gives the subscription that has ended, for a server that you told of it yourself, or `undefined` when there was none.

```ts
import { stopPush } from '@okeru/pwa';

export async function signOut(): Promise<void> {
  await stopPush();
  await fetch('/api/sign-out', { method: 'POST' });
}
```

## Data

### `outbox()`

```typescript
function outbox(): Outbox;

type Outbox = {
  get: () => readonly WaitingRequest[];
  subscribe: (listener: (waiting: readonly WaitingRequest[]) => void) => () => void;
  read: (id: string) => Promise<Response | undefined>;
  send: (id?: string) => Promise<void>;
  drop: (id: string) => Promise<void>;
};

type WaitingRequest = {
  id: string;
  url: string;
  method: string;
  since: number;
  stopped?: number | 'old';
};
```

What was sent to one of the [`resend`](../sending.md) paths without a network, and still waits.

| Of the outbox         | What it does                                                                        |
| --------------------- | ----------------------------------------------------------------------------------- |
| `get()`               | gives all that waits, the oldest first                                              |
| `subscribe(listener)` | calls the listener now and on every change. Gives the function that ends it         |
| `read(id)`            | gives what was sent, as a `Response`, or `undefined` when it does not wait any more |
| `send(id)`            | tries again now: this one, or all without an `id`                                   |
| `drop(id)`            | gives up on this one, and deletes it                                                |

Each entry has these:

| Of an entry     | What it is                                                                                                                       |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `id`            | the name for `read()`, `send()` and `drop()`                                                                                     |
| `url`, `method` | where it goes, and how                                                                                                           |
| `since`         | when it was sent, in milliseconds as of `Date.now()`                                                                             |
| `stopped`       | why okeru does not try it any more: the status of the server, such as `400`, or `'old'` after a week. `undefined` while it tries |

```ts
import { outbox } from '@okeru/pwa';

const waiting = outbox();
const stop = waiting.subscribe((all) => {
  document.querySelector('#waiting')!.textContent = `${all.length} to send`;
});
document.querySelector('#send')?.addEventListener('click', () => void waiting.send());
```

### `onChanged()`

```typescript
function onChanged(listener: (url: string) => void): () => void;
```

The page was given a kept answer, and then the network said something else: this calls the `listener` with the `url` that has changed. It is for answers that are kept with [`stale-while-revalidate`](../api-answers.md). Gives the function that ends it.

```ts
import { onChanged } from '@okeru/pwa';

const stop = onChanged((url) => {
  if (new URL(url, location.href).pathname === '/api/items') location.reload();
});
```

### `onReceived()`

```typescript
function onReceived(listener: Listener): () => void;

type Listener = (received: Received) => unknown;

type Received = {
  how: 'shared' | 'opened';
  title: string;
  text: string;
  url: string;
  files: File[];
  handles: FileSystemFileHandle[];
};
```

Calls the `listener` with what [another app has shared](../sharing.md) with this one, and with files opened with it, also when they came before this was called. Only one listener gets them: a later one takes over. Gives the function that ends it.

| Of what comes          | What it is                                                                 |
| ---------------------- | -------------------------------------------------------------------------- |
| `how`                  | `'shared'`, or `'opened'` for files that were opened                       |
| `title`, `text`, `url` | what was shared. Empty when it has none                                    |
| `files`                | the files                                                                  |
| `handles`              | for opened files, in the same order: with these the app can save into them |

When the `listener` throws, what was shared stays for up to a day, and comes again on the next visit.

```ts
import { onReceived } from '@okeru/pwa';

onReceived(async ({ how, text, files }) => {
  if (how === 'shared') document.querySelector('textarea')!.value = text;
  console.log(await files[0]?.text());
});
```

### `storageState()`

```typescript
function storageState(): Promise<StorageState>;

type StorageState = {
  usage: number | undefined;
  quota: number | undefined;
  persisted: boolean | undefined;
};
```

How much the site stores on this device. Each is `undefined` where the browser does not say.

| What it gives | What it is                                                            |
| ------------- | --------------------------------------------------------------------- |
| `usage`       | what is stored, in bytes. It is rough, as browsers blur it on purpose |
| `quota`       | what may be stored, in bytes                                          |
| `persisted`   | whether the browser has promised not to clear it by itself            |

```ts
import { storageState } from '@okeru/pwa';

const { usage = 0, quota } = await storageState();
if (quota !== undefined && usage > quota * 0.9) console.log('Nearly full');
```

### `askPersist()`

```typescript
function askPersist(): Promise<boolean | undefined>;
```

Asks the browser not to clear what the site stores when the device is full. Gives whether it has agreed, or `undefined` where the browser has no such thing. For an installed app `startPwa()` does it already, but not in Firefox, which asks the person.

```ts
import { askPersist } from '@okeru/pwa';

const isKept = await askPersist();
if (isKept !== true) console.log('Save a copy somewhere else, too');
```

## While the app is open

### `keepAwake()`

```typescript
function keepAwake(options?: AwakeOptions): () => void;

type AwakeOptions = {
  onChange?: (state: AwakeState) => void;
};

type AwakeState = 'on' | 'off' | 'refused' | 'unsupported';
```

[Keeps the screen on](../keep-awake.md) until the function that it gives is called. When the page was hidden and comes back, it asks the browser again.

`onChange` of `options` is called with each new state. Without it, you are not told.

| State           | What it means                                               |
| --------------- | ----------------------------------------------------------- |
| `'on'`          | the screen stays on                                         |
| `'off'`         | not now: the page is hidden, or the browser let go          |
| `'refused'`     | the browser does not allow it now, such as on a low battery |
| `'unsupported'` | this browser cannot do it                                   |

It throws nothing.

```ts
import { keepAwake } from '@okeru/pwa';

const letSleep = keepAwake({
  onChange: (state) => document.body.classList.toggle('stays-on', state === 'on'),
});
document.querySelector('#done')?.addEventListener('click', letSleep);
```

### `every()`

```typescript
function every(pause: number, task: (signal: AbortSignal) => unknown, options?: EveryOptions): Job;

type EveryOptions = {
  first?: number;
  retry?: number | ((failed: number) => number);
  timeout?: number;
};

type Job = {
  now: () => Promise<boolean>;
  stop: () => void;
};
```

Does something [again and again](../always-open.md), by the clock. After the device was asleep, it is done as soon as it is due. **All times are in milliseconds.**

| Argument  | What it is                                                                                                      | When left out                            |
| --------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `pause`   | the time between two rounds                                                                                     | required                                 |
| `task`    | what is done. It gets a `signal` for `fetch()`. A round has failed when it throws                               | required                                 |
| `first`   | the time until the first round, never longer than `pause`                                                       | `0`, at once                             |
| `retry`   | the time until the next try after one has failed, or a function that gets how many failed in a row and gives it | `60000`, or `pause` when that is shorter |
| `timeout` | after this, a round has failed, and its `signal` is aborted                                                     | as long as `pause`                       |

| What it gives | What it does                                                                             |
| ------------- | ---------------------------------------------------------------------------------------- |
| `now()`       | does it now, and gives whether it worked. A round that is under way is not started twice |
| `stop()`      | ends it, and aborts the round that is under way                                          |

It throws a `RangeError` when `pause`, `retry` or `timeout` is not above 0. What goes wrong in a `task` is written to the console and not thrown.

```ts
import { every } from '@okeru/pwa';

const news = every(
  10 * 60_000,
  async (signal) => {
    const answer = await fetch('/api/news', { signal });
    if (!answer.ok) throw new Error(`The server said ${answer.status}`);
    document.querySelector('#news')!.textContent = await answer.text();
  },
  { timeout: 20_000, retry: (failed) => Math.min(failed * 5000, 60_000) },
);
document.querySelector('#reload')?.addEventListener('click', () => void news.now());
```

### `createTask()`

```typescript
function createTask<Given extends unknown[], Result>(
  work: (signal: AbortSignal, ...given: Given) => Result,
): Task<Given, ValueOf<Awaited<Result>>>;

type Task<Given extends unknown[], Value> = {
  get: () => TaskState<Value>;
  subscribe: (listener: (state: TaskState<Value>) => void) => () => void;
  run: (...given: Given) => void;
  stop: () => void;
};

type TaskState<Value> = {
  isRunning: boolean;
  value: Value | undefined;
  error: Error | undefined;
};

type ValueOf<Result> =
  Result extends ReadableStream<infer Piece>
    ? Piece
    : Result extends AsyncIterable<infer Piece>
      ? Piece
      : Result;
```

Makes long work into a state that [any framework can show](../../webview/rust.md#show-it-with-react-vue-or-svelte). `work` gets a `signal` first, and then what you give to `run()`. When it gives a stream or an async iterable, each piece becomes the `value` as it comes.

| What it gives         | What it does                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------- |
| `get()`               | gives the state                                                                                     |
| `subscribe(listener)` | calls the listener now and on every change. Gives the function that ends it                         |
| `run(...given)`       | begins the work. What still runs is stopped first, so an older result never comes after a newer one |
| `stop()`              | stops the work. The `value` stays                                                                   |

| Of the state | What it is                                                                      |
| ------------ | ------------------------------------------------------------------------------- |
| `isRunning`  | whether it is at work                                                           |
| `value`      | the last one that came. It stays while the next work runs. `undefined` at first |
| `error`      | why the last work failed, or `undefined`                                        |

`run()` throws nothing: what goes wrong is in `error`.

```ts
import { createTask } from '@okeru/pwa';

const search = createTask(async (signal, words: string) => {
  const answer = await fetch(`/api/search?q=${encodeURIComponent(words)}`, { signal });
  return (await answer.json()) as string[];
});
search.subscribe(({ isRunning, value = [], error }) => {
  document.querySelector('#found')!.textContent = error?.message ?? value.join(', ');
  document.body.classList.toggle('is-busy', isRunning);
});
search.run('milk');
```

## How it is shown

### `toggleFullscreen()`

```typescript
function toggleFullscreen(): Promise<'on' | 'off' | 'refused' | 'unsupported'>;
```

Shows the page [over the whole screen](../always-open.md#over-the-whole-screen), or ends that. Call it when somebody clicks, for browsers refuse it otherwise. It gives how the page is shown now, `'on'` or `'off'`, or `'refused'` when the browser did not do it, or `'unsupported'`, as on an iPhone. It throws nothing.

```ts
import { toggleFullscreen } from '@okeru/pwa';

const button = document.querySelector<HTMLButtonElement>('#full')!;
button.addEventListener('click', async () => {
  button.hidden = (await toggleFullscreen()) === 'unsupported';
});
```

### `openedAsApp()`

```typescript
function openedAsApp(): boolean;
```

Whether the page was [opened from its icon](../always-open.md#opened-as-an-app-or-in-a-browser) or in a window of `@okeru/webview`, and not in a tab. It starts nothing, so you can ask it before `startPwa()`.

```ts
import { openedAsApp } from '@okeru/pwa';

document.body.classList.toggle('is-app', openedAsApp());
```
