# Functions for programs

All come from `@okeru/webview/page`. Whoever gets code into your page can call these, too, so allow only what your app needs.

## Programs of the computer

### `runCommand()`

```typescript
function runCommand(
  program: string,
  args?: readonly Argument[],
  options?: RunOptions,
): Promise<Result>;

type Argument = string | FileSystemHandle;

type RunOptions = CommandOptions & {
  input?: string | Uint8Array;
  signal?: AbortSignal;
  encoding?: string;
};

type CommandOptions = {
  cwd?: Argument;
  env?: Readonly<Record<string, string>>;
};

type Result = Ended & {
  readonly output: string;
  readonly errors: string;
};

type Ended = {
  readonly code: number | undefined;
};
```

[Runs a program](../commands.md#run-a-command) and waits for its end. Each argument reaches the program as it is, and no shell reads it. Needs `--allow any-command`, or the command in [`mayRun`](../commands.md#only-some-commands), where `cwd` and `env` cannot be given.

| Argument   | What it is                                                                       | When left out                 |
| ---------- | -------------------------------------------------------------------------------- | ----------------------------- |
| `program`  | its name, or the path to it                                                      | required                      |
| `args`     | its arguments. A file or a folder that the person has chosen stands for its path | none                          |
| `cwd`      | the folder that it runs in                                                       | the home folder of the person |
| `env`      | variables besides those that the app has                                         | none                          |
| `input`    | what it reads, a text or bytes                                                   | nothing                       |
| `signal`   | stops it, such as `AbortSignal.timeout(10_000)`                                  | there is no limit             |
| `encoding` | the letters that it writes in, such as `shift_jis`                               | `utf8`                        |

| What it gives      | What it is                                                         |
| ------------------ | ------------------------------------------------------------------ |
| `code`             | what it ended with. `undefined` when something else has stopped it |
| `output`, `errors` | what it has written, as text                                       |

| It fails with          | When                                                          |
| ---------------------- | ------------------------------------------------------------- |
| `NotAllowedError`      | the app does not say that it runs this                        |
| `NotFoundError`        | there is no such program, or no such folder                   |
| the reason of `signal` | `signal` has stopped it: an `AbortError`, or a `TimeoutError` |
| `NotSupportedError`    | it is a browser                                               |

**A `code` other than 0 is no error.** Look at it yourself.

```ts
import { runCommand } from '@okeru/webview/page';

const { code, output, errors } = await runCommand('git', ['status', '--short'], {
  cwd: '/Users/me/my-app',
  signal: AbortSignal.timeout(10_000),
});
console.log(code === 0 ? output : errors);
```

### `runInShell()`

```typescript
function runInShell(line: string, options?: RunOptions): Promise<Result>;
```

Has a shell read one `line`, such as `git log | head -5`: `sh`, or `cmd.exe` on Windows. The `options`, what it gives and how it fails are those of [`runCommand()`](#runcommand). Needs `--allow any-command`; `mayRun` is not enough.

**Put nothing into `line` that is not written in your code**, such as the name of a file: it could be another command.

```ts
import { runInShell } from '@okeru/webview/page';

const { output } = await runInShell('git log --oneline | head -5');
console.log(output);
```

### `startCommand()`

```typescript
function startCommand(
  program: string,
  args?: readonly Argument[],
  options?: CommandOptions,
): Promise<RunningCommand>;

type RunningCommand = Running & {
  readonly errors: ReadableStream<Uint8Array<ArrayBuffer>>;
};

type Running = {
  readonly input: WritableStream<string | Uint8Array>;
  readonly output: ReadableStream<Uint8Array<ArrayBuffer>>;
  readonly ended: Promise<Ended>;
  readonly stop: () => Promise<void>;
};
```

Begins [a program that goes on](../commands.md#a-program-that-goes-on). `program`, `args`, `cwd` and `env` are those of [`runCommand()`](#runcommand), it needs `--allow any-command` or `mayRun` in the same way, and it fails in the same cases. The program is stopped when the page goes.

| What it gives      | What it is                                                                         |
| ------------------ | ---------------------------------------------------------------------------------- |
| `input`            | a stream to write text or bytes into. Closing it is the end of the input           |
| `output`, `errors` | streams of bytes. Read both, or `cancel()` one: the program waits after about 1 MB |
| `ended`            | done when the program has ended. Its `code` is as in `runCommand()`                |
| `stop()`           | ends the program, and all that it has begun itself                                 |

```ts
import { startCommand } from '@okeru/webview/page';

const server = await startCommand('bun', ['run', 'dev'], { cwd: '/Users/me/my-app' });
void server.errors.cancel();
const text = server.output.pipeThrough(new TextDecoderStream());
void text.pipeTo(new WritableStream({ write: (part) => console.log(part) }));
document.querySelector('#stop')?.addEventListener('click', () => void server.stop());
```

### `openTerminal()`

```typescript
function openTerminal(options?: TerminalOptions): Promise<Terminal>;

type TerminalOptions = CommandOptions & {
  columns?: number;
  rows?: number;
  program?: string;
  args?: readonly Argument[];
};

type Terminal = Running & {
  readonly resize: (columns: number, rows: number) => Promise<void>;
};
```

Opens [a terminal](../commands.md#a-terminal), whose output is for something that shows terminals, such as xterm.js. Needs `--allow any-command`. It gives what [`startCommand()`](#startcommand) gives, but without `errors`, for a terminal has all in its `output`.

| Of `options`         | What it is                          | When left out                                    |
| -------------------- | ----------------------------------- | ------------------------------------------------ |
| `columns`, `rows`    | its size, in letters                | `80` and `24`                                    |
| `program`            | what runs in it                     | the shell of the person, or `cmd.exe` on Windows |
| `args`, `cwd`, `env` | as in [`runCommand()`](#runcommand) | as there                                         |

Call `resize()` with the new columns and rows when its size changes.

```ts
import { openTerminal } from '@okeru/webview/page';

const shell = await openTerminal({ columns: 100, rows: 30 });
const keys = shell.input.getWriter();
await keys.write('ls\r');
await shell.resize(120, 40);
```

### `callHelper()`

```typescript
function callHelper(
  name: string,
  value?: unknown,
  files?: readonly FileSystemHandle[],
): Promise<unknown>;
```

Has [the helper](../helper.md) of the app do something, and gives what it answers. Look at the answer before you use it, for nobody has. Needs `--helper`. A helper in Rust has [functions with types](../rust.md) instead.

| Argument | What it is                                                                | When left out   |
| -------- | ------------------------------------------------------------------------- | --------------- |
| `name`   | what the helper is to do. The names are yours                             | required        |
| `value`  | anything that JSON can have                                               | nothing is sent |
| `files`  | files and folders that the person has chosen. The helper gets their paths | none            |

It fails with an `Error` that has the words of the helper, with a `NotAllowedError` in an app without a helper, and with a `NotSupportedError` in a browser.

```ts
import { callHelper } from '@okeru/webview/page';

const [file] = await showOpenFilePicker();
const lines = await callHelper('count', { empty: false }, [file]);
if (typeof lines === 'number') console.log(`${lines} lines`);
```

## Servers

### `appFetch()`

```typescript
function appFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
```

[`fetch()` that needs no CORS](../fetch.md), for the addresses in [`connect`](../connect.md). `input` and `init` are those of `fetch()`, and so is the `Response`. In a browser it is `fetch()` itself. There is no time limit, so give a `signal`.

| It fails with          | When                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------- |
| `NotAllowedError`      | the address is not in `connect`. The message says which one                            |
| `TypeError`            | there is no answer, as with `fetch()`, or a stream would have to be sent a second time |
| the reason of `signal` | `signal` has stopped it                                                                |

An answer such as 404 is no error. Look at `ok`.

```ts
import { appFetch } from '@okeru/webview/page';

const answer = await appFetch('https://api.example.com/items', {
  signal: AbortSignal.timeout(10_000),
});
if (!answer.ok) throw new Error(`The server said ${answer.status}`);
const items: unknown = await answer.json();
```

## Pasting into other apps

### `pasteIntoOtherApp()`

```typescript
function pasteIntoOtherApp(text?: string): Promise<boolean>;
```

Goes to the app that was in front before, and [pastes there](../paste.md): the `text`, or without one what is in the clipboard. The text stays in the clipboard. Gives whether the keys for pasting were sent. It gives `false` when the person went to yet another app, or when another text is on its way. In a browser, the text is only copied, and it gives `false`. Needs `--allow paste`.

```ts
import { pasteIntoOtherApp } from '@okeru/webview/page';

const isPasted = await pasteIntoOtherApp('Thank you for your message.');
if (!isPasted) alert('It is copied. Paste it yourself.');
```

### `mayPaste()`

```typescript
function mayPaste(): Promise<boolean>;
```

Whether the system lets the app paste into others. On a Mac the person has to allow it first, with [`askToPaste()`](#asktopaste). `false` on Wayland and in a browser. Needs `--allow paste`.

```ts
import { mayPaste } from '@okeru/webview/page';

document.querySelector<HTMLElement>('#allow-pasting')!.hidden = await mayPaste();
```

### `askToPaste()`

```typescript
function askToPaste(guide?: Guide | false): Promise<boolean>;

type Guide = {
  color?: string;
  text?: string;
};
```

Shows the person [where to allow it](../paste.md#let-the-person-allow-it-on-a-mac), unless they have. It gives what [`mayPaste()`](#maypaste) gives, at once, and does not wait for them. Needs `--allow paste`.

`guide` is for [the steps beside the settings](../paste.md#the-steps-beside-the-settings) of a Mac. `false` shows none.

| Of `guide` | What it is                                        | When left out            |
| ---------- | ------------------------------------------------- | ------------------------ |
| `color`    | the colour of the frame, as `#rrggbb`             | `#d92d20`, a red         |
| `text`     | what the app needs it for, with up to 300 letters | only the steps are shown |

```ts
import { askToPaste } from '@okeru/webview/page';

document.querySelector('#allow-pasting')?.addEventListener('click', () => {
  void askToPaste({ text: 'Memo pastes the phrase that you choose.' });
});
```

## Signing in

### `signInAt()`

```typescript
function signInAt(address: string, back: string): Promise<string | undefined>;
```

Opens the page of a service that the person signs in on, in their browser. Gives the link that the service ends with, and brings the window to the front. Any website can open such a link, so [compare what is in it](../signing-in.md).

| Argument  | What it is                                                                                                                       |
| --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `address` | where the service begins, with `https`                                                                                           |
| `back`    | how the link begins, such as `notes://signed-in`. Its first part has to be in [`protocol_handlers`](../links.md) of the manifest |

It gives `undefined` once the app calls it again. Nobody tells the app when the person closes the page in the browser. It fails with a `TypeError` when `address` or `back` cannot work, and with an `Error` in a browser.

```ts
import { signInAt } from '@okeru/webview/page';

document.querySelector('#sign-in')?.addEventListener('click', async () => {
  const link = await signInAt('https://login.example.com/authorize?…', 'notes://signed-in');
  if (link !== undefined) console.log(new URL(link).searchParams.get('code'));
});
```

## Secrets, and who is there

### `getSecret()`

```typescript
function getSecret(name: string): Promise<string | undefined>;
```

What the app has [put away](../secrets.md) under this `name`, or `undefined` when there is none, and in a browser. Needs `--allow secrets`. For a secret with `verify`, the system asks the person first. When they say no or are not known, it fails with a `NotAllowedError`.

```ts
import { getSecret } from '@okeru/webview/page';

const token = await getSecret('token');
if (token === undefined) location.assign('/sign-in.html');
```

### `setSecret()`

```typescript
function setSecret(
  name: string,
  text: string | null,
  options?: {
    verify?: string;
  },
): Promise<void>;
```

Puts a password or a token into [the place that the system has for it](../secrets.md). `null` takes it away. In a browser nothing is kept. Needs `--allow secrets`.

| Argument | What it is                                                                                                                                                                            | When left out   |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `name`   | 1 to 255 letters                                                                                                                                                                      | required        |
| `text`   | at most 2560 bytes, or 2048 with `verify`                                                                                                                                             | required        |
| `verify` | [the system asks who is there](../secrets.md#only-for-the-person-at-the-computer) before it gives the secret out, with these words of 1 to 100 letters. Needs `--allow identity`, too | it does not ask |

| It fails with       | When                                                               |
| ------------------- | ------------------------------------------------------------------ |
| `NotAllowedError`   | the person did not unlock the place, or said no                    |
| `NotSupportedError` | a Linux without a keyring, or `verify` where the system cannot ask |
| `InvalidStateError` | something is too long                                              |

```ts
import { setSecret } from '@okeru/webview/page';

export const signIn = (token: string) => setSecret('token', token);
export const signOut = () => setSecret('token', null);
```

### `canVerifyPerson()`

```typescript
function canVerifyPerson(): Promise<boolean>;
```

Whether the system can [ask who the person is](../verify.md). `false` on Linux, in a browser, and where nothing is set up. Needs `--allow identity`.

```ts
import { canVerifyPerson } from '@okeru/webview/page';

document.querySelector<HTMLElement>('#show-diary')!.hidden = !(await canVerifyPerson());
```

### `verifyPerson()`

```typescript
function verifyPerson(reason: string): Promise<Verdict>;

type Verdict = 'verified' | 'refused' | 'unavailable';
```

The system asks the person to show that the computer is theirs, with a finger, a face, a PIN or a password. The `reason` is shown with it. Begin it with a verb, such as `show the diary`. Needs `--allow identity`.

| What it gives   | What it means                                                                     |
| --------------- | --------------------------------------------------------------------------------- |
| `'verified'`    | it is the person                                                                  |
| `'refused'`     | they closed the question, or were not known                                       |
| `'unavailable'` | the system cannot ask, as on Linux and in a browser. **Do not take it for a yes** |

```ts
import { verifyPerson } from '@okeru/webview/page';

document.querySelector('#show-diary')?.addEventListener('click', async () => {
  const verdict = await verifyPerson('show the diary');
  if (verdict === 'verified') document.querySelector<HTMLElement>('#diary')!.hidden = false;
});
```
