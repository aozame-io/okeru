# Commands and terminals

The page can run programs of the computer, and open a terminal in the app with the real shell of the person. It works only in an app that says so, for whoever can do this can do anything on the computer. Read [Safety](#safety) before you hand such an app out.

For work that only your app does, [a program of your own](helper.md) is safer: it comes with the app, and the page can run nothing else.

```sh
bunx @okeru/webview dist --id io.example.app --allow any-command
```

## Run a command

```ts
import { runCommand } from '@okeru/webview/page';

const { code, output, errors } = await runCommand('git', ['status', '--short']);
console.log(code === 0 ? output : errors);
```

`runCommand()` waits until the program has ended. Another `code` than 0 throws no error, as each program means something else by it, so look at `code` yourself. Each argument reaches the program as it is, also with spaces and quotes in it: no shell reads it. Only a `.cmd` or `.bat` file of Windows, such as `npm`, is read by `cmd.exe`, and okeru escapes the arguments for that.

| Option     | What it is                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `cwd`      | the folder it runs in: a path, or a folder that the person [has chosen](files.md). Without it, the home folder of the person |
| `env`      | variables besides those that the app has                                                                                     |
| `input`    | what the program reads, a text or bytes                                                                                      |
| `signal`   | stops it, such as `AbortSignal.timeout(10_000)`                                                                              |
| `encoding` | the letters it writes in, when they are not UTF-8. Some programs of a Japanese Windows need `shift_jis`                      |

A file that the person has chosen can be an argument too: `runCommand('ffmpeg', ['-i', file, 'out.mp4'])`. The program gets its path. okeru does not tell the page that path, but the program may write it in its output.

For a pipe or `&&` there is `runInShell('git log | head -5')`, with the same options and the same result. `sh` reads the line, and on Windows `cmd.exe`. **Never put anything into that line that is not written in your code**, such as the name of a file or what the person has typed (command injection). With a file named `a & rm -rf ~`, all in the home folder would be deleted. For such texts there is `runCommand()`.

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
screen.focus();
// The shell waits until the screen has drawn what came before
await shell.output.pipeTo(
  new WritableStream({ write: (part) => new Promise((done) => screen.write(part, done)) }),
);
screen.write('\r\n[ended]');
```

Colours, Ctrl+C, and programs that fill the screen, such as `vim` and `top`, work, for the shell is in a pseudo terminal: a pty on macOS and Linux, and ConPTY on Windows (from Windows 10 1809 on). It is the login shell of the person, and `cmd.exe` on Windows. `openTerminal({ program: 'powershell.exe' })` opens another, with `args`, `cwd` and `env` as above. `ended` gives its code.

If your app has [menus](menus.md), they get their keys before the page. With an entry for `CmdOrCtrl+W` or `CmdOrCtrl+F`, Ctrl+W and Ctrl+F do not reach the shell on Windows and Linux. While the terminal has the focus, call `setMenu()` with a menu that leaves out such a `key`. On macOS these entries take Command, and Ctrl stays free for the shell.

## When the page goes

Programs belong to the page that began them. They are stopped when the window closes, when the page is loaded again or moves to another page, and when you call `stop()`. On macOS and Linux they are asked to end first, and what is still there after 2 seconds is ended, with all that they have begun themselves, also with `nohup`. On Windows, commands are ended at once, and terminals close as the window of a console does.

- What has made itself a service goes on (a daemon, which has left its session and its parent), and so does what runs as another user, such as with `sudo`
- When a command has ended without being stopped, what it left running in the background goes on
- When the app crashes, a command on macOS and Linux that writes nothing may go on

## Only some commands

If your app needs only a few commands, name them instead of `any-command`. Nothing else runs then, and `runInShell()` and `openTerminal()` do not work.

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    mayRun: [
      ['ffprobe', '-hide_banner', '<file>'],
      ['sw_vers', '-productVersion'],
    ],
  },
});
```

`<file>` stands for one file or folder that the person has chosen. The page cannot put a path there itself. In an app with [`files`](disk.md), it can also be anything in the folders that you have named there. A command can change it even when the page may only read it. `*` stands for any one argument that the page chooses, only not one that begins with `-`, or on Windows with `/`, for that would be an option. For a file, take `<file>`. The commands run in the home folder of the person, and the page can give neither `cwd` nor `env`: many programs, such as `git`, read settings in the folder that they run in, and those can name other commands.

On the command line it is `--may-run "ffprobe -hide_banner <file>"`, once for each command. It is taken apart at the spaces, so an argument with a space in it has to be in the file.

Look at what the program itself can do. **With a program that runs the code it is given, such as `['sh', '-c', '*']` or `['bun', '*']`, anything runs again.** With `*`, the page can also name any path or address: `['ffmpeg', '-i', '*', '*']` could write over every file of the person, and send them away.

## Safety

If bad code gets into the page of an app with `any-command`, it can read, change, delete and send all files that the person can, and install other programs. What okeru allows or refuses for files, also in [`files`](disk.md#what-the-app-can-reach), does not matter any more then, for commands go around it.

What okeru does: only the page in your app can ask for a program. Frames, other sites and what a server on this computer shows are refused, and a link to another site opens in the browser. Without `any-command` and `mayRun`, no app runs anything.

What you have to do:

- **When a few commands are enough, do not take `any-command`.** Name [only those](#only-some-commands)
- **Give the page a Content-Security-Policy.** Code that gets in from outside then mostly does not run. It does not take the place of the other points. okeru tells you when `index.html` has none

  ```html
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; base-uri 'none'"
  />
  ```

- **Never put what comes from outside into the page as HTML.** Take `textContent` and not `innerHTML` for the output of programs, the names of files, and what a server says
- **Load no scripts from other sites.** Build them into the app, and look at the packages that you add
- **Ask the person before a command changes or deletes something**

## What does not work

- A window that asks for the password of an administrator. In a terminal, `sudo` works
- On Windows, a `.cmd` or `.bat` file as `program` of `openTerminal()`. Open the shell, and write its name there. `runCommand()` runs them
- From a Web Worker. Call it in the page, and pass on what comes
- In a browser. The functions fail there with `NotSupportedError`, so ask `isInWindow()` first
