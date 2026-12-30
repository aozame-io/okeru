# Native code of your own

When the web and the window are not enough, you can add a program of your own: a **helper**. It goes into the app, and the page calls it like a function.

**In Rust, begin with [Functions in Rust](rust.md).** okeru builds the helper there, and the page gets its functions with their types. This page is about a helper in any other language that makes a program, such as Go, Swift, C#, or TypeScript with Bun. It can also be a program that you have already.

Tauri, another tool that makes apps with a web view, has the same idea under the name sidecar.

For programs that the computer already has, such as `git`, and for a terminal, there are [commands](commands.md).

okeru does not build such a helper, and it does not build the window again for it. An app without one stays as it is.

## The page

```ts
import { callHelper } from '@okeru/webview/page';

// TypeScript does not know this function yet
declare function showOpenFilePicker(): Promise<FileSystemFileHandle[]>;

const [file] = await showOpenFilePicker();
const lines = await callHelper('count', { empty: false }, [file]);
```

| Argument | What it is                                                                                                                        |
| -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `name`   | what the helper is to do. The names are yours                                                                                     |
| `value`  | anything that JSON can have. It can be left out                                                                                   |
| `files`  | handles, as the [file dialogs](files.md) give them, and not the `File` of `getFile()`. The helper gets the paths. Can be left out |

It gives what the helper answers, as `unknown`: look at it before you use it. Bytes have to go as text, such as Base64, which is slow from about 1 MB on. A helper [in Rust](rust.md) gets them as they are.

## The helper

For each call, it reads a line of JSON from its standard input:

```json
{ "id": 1, "name": "count", "value": { "empty": false }, "files": ["/home/me/notes.txt"] }
```

It writes its answer as a line with the same `id` to its standard output:

```json
{ "id": 1, "value": 12 }
```

Or why it cannot:

```json
{ "id": 1, "error": "the file is empty" }
```

Flush the output after each line. Some languages hold it back otherwise, and the page waits.

In TypeScript:

```ts
// helper/main.ts
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';

type Call = { id: number; name: string; value: { empty: boolean }; files: string[] };

async function work({ name, value, files }: Call): Promise<unknown> {
  if (name !== 'count' || files[0] === undefined) throw new Error(`there is no ${name}`);
  const text = await readFile(files[0], 'utf8');
  return text.split('\n').filter((line) => value.empty || line !== '').length;
}

createInterface({ input: process.stdin }).on('line', async (line) => {
  const call = JSON.parse(line) as Call;
  try {
    console.log(JSON.stringify({ id: call.id, value: await work(call) }));
  } catch (error) {
    console.log(JSON.stringify({ id: call.id, error: String(error) }));
  }
});
```

```sh
bun build --compile helper/main.ts --outfile build/helper
```

The same in Rust, with `serde_json` and without what [okeru has for Rust](rust.md):

```rust
use serde_json::{Value, json};

fn work(call: &Value) -> Result<Value, String> {
    let file = call["files"][0].as_str().ok_or("there is no file")?;
    let text = std::fs::read_to_string(file).map_err(|error| error.to_string())?;
    let empty = call["value"]["empty"] == true;
    Ok(text.lines().filter(|line| empty || !line.is_empty()).count().into())
}

fn main() {
    for line in std::io::stdin().lines().map_while(Result::ok) {
        let call: Value = serde_json::from_str(&line).unwrap();
        println!("{}", match work(&call) {
            Ok(value) => json!({ "id": call["id"], "value": value }),
            Err(error) => json!({ "id": call["id"], "error": error }),
        });
    }
}
```

A helper made by Bun has all of Bun in it, about 110 MB on Linux before the installer packs it. The one in Rust above has less than 1 MB.

## Put it into the app

Build the helper first, then name it:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: { page: 'dist', id: 'io.example.app', helper: 'build/helper' },
});
```

Or with `--helper build/helper` on the command line. Do not build it into the folder that the app is written into (`native`), for that is written anew.

- The helper is for the system that it was built on, as the app is. On Windows you can leave out `.exe`
- On macOS, the app is for Macs with Apple silicon, and the helper has to be as well. One that is not is an error. On a Mac with Intel, build it for them. For Bun that target is `bun-darwin-arm64`
- [`okeru-webview dev`](developing.md) takes the helper too. After you build it again, run the command again. Only one [in Rust](rust.md) is renewed by itself

## How it runs

- It starts with the first call, and stays. All windows of the app share it. On Windows, an app that is opened a second time has a helper of its own
- Several calls can be on the way at once, and it can answer them in any order. One that works on one line after another, as in Rust above, lets the next call wait
- If it ends, the calls that wait fail with an `InvalidStateError`. The next call starts it again. There is no time limit, so answer every call
- When the app ends, the input of the helper is closed, and it has to end by itself then. Both examples do that. okeru does not kill it, so that it can finish what it is writing
- What it writes to standard error, and lines that are no answer, are shown in the terminal of `okeru-webview dev`
- It gets only ASCII, with everything else as `\u3042`, which every JSON reader knows. It has to answer in UTF-8

## What the page can do with it

A mistake in the page, or in a package that you use, can call the helper too. So this is what okeru holds to:

- The page can call only this one program. It cannot choose another, and gives no arguments for a command line
- `files` takes only what the person has chosen in this window, what lies in a folder that they chose, and the files that they opened with the app. The page cannot name a path. In an app with [files by path](disk.md), it can also be a handle that the page made for a path that the app can reach, and the helper gets files that the page may only read, too
- Pages of other sites in a frame cannot call it

The rest is up to the helper: **it can do whatever the person can do on the computer.** Give it a few names with one task each, and never one such as `run` that takes a command. Take paths from `files`, not from `value`. Look at `value` as at a request to a server.

## When a call fails

| Error               | Why                                                                         |
| ------------------- | --------------------------------------------------------------------------- |
| `Error`             | the helper answered with `error`. The message is that text                  |
| `NotAllowedError`   | the app has no helper, or the file was not chosen in this window            |
| `InvalidStateError` | the helper does not start, or it has ended                                  |
| `TypeError`         | something in `files` is no handle from the window, such as a `File`         |
| `NotSupportedError` | the page is in a browser. Ask [`isInWindow()`](api/page.md) before you call |

In a [test](testing.md), open the app with `files` to give a file to the helper: those of `app.choose()` do not reach it.

## Sign it too

[`--sign`](signing.md) signs the helper together with the app. There is nothing to add, except for a helper made by Bun on macOS. An app that is signed for others may not make code while it runs, and Bun does that. So say, after each build, that the helper may:

```xml
<!-- helper/entitlements.plist -->
<plist version="1.0">
  <dict>
    <key>com.apple.security.cs.allow-jit</key>
    <true/>
    <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
    <true/>
  </dict>
</plist>
```

```sh
bun build --compile helper/main.ts --outfile build/helper
codesign --force --sign - --entitlements helper/entitlements.plist build/helper
```

`--sign` puts your certificate in place of this signature, and keeps what the helper may do. To sign without `--sign`, sign the helper before the app. It lies beside the program of the window, and is called like it with `-helper` at the end.
