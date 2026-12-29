# Commands and terminals

The page can run programs of the computer, and open a terminal in the app with the real shell of the person. It works only in an app that says so, for whoever can do this can do anything on the computer. Read [Safety](#safety) before you hand such an app out.

```sh
bunx @okeru/webview dist --id io.example.app --allow any-command
```

## Run a command

```ts
import { runCommand } from '@okeru/webview/page';

const { code, output, errors } = await runCommand('git', ['status', '--short']);
console.log(code === 0 ? output : errors);
```

`runCommand()` waits until the program has ended. Another `code` than 0 is no error here, as each program means something else by it. Each argument reaches the program as it is, also with spaces and quotes in it: no shell reads it.

| Option     | What it is                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `cwd`      | the folder it runs in: a path, or a folder that the person [has chosen](files.md). Without it, the home folder of the person |
| `env`      | variables besides those that the app has                                                                                     |
| `input`    | what the program reads, a text or bytes                                                                                      |
| `signal`   | stops it, such as `AbortSignal.timeout(10_000)`                                                                              |
| `encoding` | the letters it writes in, when they are not UTF-8. Some programs of a Japanese Windows need `shift_jis`                      |

A file that the person has chosen can be an argument too: `runCommand('ffmpeg', ['-i', file, 'out.mp4'])`. The program gets its path, and the page does not learn it. On Windows this works with files, but not with folders.

For a pipe or `&&` there is `runInShell('git log | head -5')`. `sh` reads the line, and on Windows `cmd.exe`. **Never put anything into that line that you have not written yourself**, such as the name of a file: `a & rm -rf ~` would be a command. `runCommand()` has no such problem.

## A program that goes on

```ts
import { startCommand } from '@okeru/webview/page';

const server = await startCommand('bun', ['run', 'dev'], { cwd: '/Users/me/my-app' });
document.querySelector('#stop')?.addEventListener('click', () => void server.stop());

const show = (from: ReadableStream<Uint8Array<ArrayBuffer>>) =>
  from
    .pipeThrough(new TextDecoderStream())
    .pipeTo(new WritableStream({ write: (text) => document.body.append(text) }));
await Promise.all([show(server.output), show(server.errors)]);
console.log((await server.ended).code);
```

`output` and `errors` are streams of bytes. While you do not read, the program has to wait after about 1 MB, so read both, or `cancel()` the one that you do not need. `input` is a stream to write into, and closing it is the end of the input. `stop()` ends the program.

## A terminal

okeru opens the shell, and [xterm.js](https://xtermjs.org) or another package draws it. Add that with `bun add @xterm/xterm @xterm/addon-fit`.

```ts
import { openTerminal } from '@okeru/webview/page';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';

import '@xterm/xterm/css/xterm.css';

const screen = new Terminal();
const fit = new FitAddon();
screen.loadAddon(fit);
screen.open(document.querySelector<HTMLElement>('#terminal')!);
fit.fit();

const shell = await openTerminal({ columns: screen.cols, rows: screen.rows });
const keys = shell.input.getWriter();
screen.onData((text) => void keys.write(text));
screen.onResize(({ cols, rows }) => void shell.resize(cols, rows));
addEventListener('resize', () => fit.fit());
// The shell waits until the screen has drawn what came before
await shell.output.pipeTo(
  new WritableStream({ write: (part) => new Promise((done) => screen.write(part, done)) }),
);
screen.write('\r\n[ended]');
```

Colours, `vim`, `top` and Ctrl+C work, for the shell has a real terminal: a pty on macOS and Linux, and ConPTY on Windows (from Windows 10 1809 on). It is the shell of the person, and `cmd.exe` on Windows. `openTerminal({ program: 'powershell.exe' })` opens another, with `args`, `cwd` and `env` as above. `ended` gives its code.

## When the page goes

Programs belong to the page that began them. They are stopped when the window closes, when the page is loaded again or moves to another page, and when you call `stop()`: first they are asked to end, and after 2 seconds they are ended. What they have begun themselves is stopped too. On Windows, commands are ended at once.

- What makes itself free of its terminal goes on, such as with `nohup`
- When a command has ended by itself, what it left running goes on
- When the app crashes, macOS and Linux do not end a command that writes nothing

## Only some commands

If your app needs only a few commands, name them instead of `any-command`. Nothing else runs then, no shell and no terminal of the person either.

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    commands: [
      ['git', 'status', '--short'],
      ['ffmpeg', '-i', '*', '-y', '*'],
    ],
  },
});
```

`*` stands for one argument that the page chooses. It cannot begin with `-`, so it is never another option. The page cannot give `env`, and `cwd` has to be a folder that the person has chosen. On the command line it is `--command "git status --short"`.

Look at what the program itself can do. With `['sh', '-c', '*']` or `['bun', '*']`, anything runs again. `git` runs what the settings of a folder say, so a folder of somebody else can bring its own commands.

## Safety

With `any-command`, code that gets into your page can read, change and send every file of the person, and install programs. All that okeru allows or refuses for files does not matter any more then.

What okeru does: only the page in your app can ask for a program. A frame, another site and a page that a server on this computer shows are refused, and a link to another site opens in the browser. Nothing runs in an app that does not say so.

What you have to do:

- **Give the page a Content-Security-Policy.** Code that gets in from outside then does not run. okeru tells you when `index.html` has none

  ```html
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:"
  />
  ```

- **Never put what comes from outside into the page as HTML.** Take `textContent` and not `innerHTML` for the output of programs, the names of files, and what a server says
- **Load no scripts from other sites.** Build them into the app, and look at the packages that you add
- Ask the person before something is changed or deleted
- When a few commands are enough, name only those

## What does not work

- A window that asks for the password of an administrator. In a terminal, `sudo` works
- On Windows, a `.cmd` or `.bat` file as `program` of `openTerminal()`. Open the shell, and write its name there. `runCommand()` runs them
- From a Web Worker. Call it in the page, and pass on what comes
- In a browser. The functions fail there with `NotSupportedError`, so ask `isInWindow()` first
