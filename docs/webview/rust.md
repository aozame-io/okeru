# Functions in Rust

Write a function in Rust, and the page calls it as if it were its own. The other way round works too: Rust calls functions of the page.

It is for what TypeScript is too slow for, or what the web cannot do. The functions are in a program of their own, the [helper](helper.md), which comes with the app. okeru builds it together with the page, so it needs Rust 1.88 or later on your computer: [rustup.rs](https://rustup.rs). The people who use the app need nothing.

Your helper is in Go, or built already? [Native code of your own](helper.md) is about any other program.

## Begin

Make a folder `helper` beside `package.json`, with these two files:

```toml
# helper/Cargo.toml
[package]
name = "helper"
version = "0.1.0"
edition = "2024"

[dependencies]
# It comes with @okeru/webview
okeru = { path = "../node_modules/@okeru/webview/rust" }
```

```rust
// helper/src/main.rs
use okeru::{File, Result};

/// How many lines a file has.
#[okeru::function]
fn count_lines(file: File, empty: bool) -> Result<usize> {
    let text = std::fs::read_to_string(file)?;
    Ok(text.lines().filter(|line| empty || !line.is_empty()).count())
}

fn main() {
    okeru::run();
}
```

Name the folder in the settings. You do this once, and the folder may have any name:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: { id: 'io.example.app', helper: 'helper' },
});
```

Then call it:

```ts
import { countLines } from '@okeru/helper';

// TypeScript does not know this function yet
declare function showOpenFilePicker(): Promise<FileSystemFileHandle[]>;

const [file] = await showOpenFilePicker();
const lines = await countLines(file, false);
```

`count_lines` is `countLines` here, with its types and its comment. From now on you write only the function in Rust and its call: the types, and what editors suggest, follow each time you save, while `bunx @okeru/webview dev` runs.

You do not install `@okeru/helper`: okeru writes it into `node_modules` when it builds the helper, so there is no generated code among yours. Rust builds into `helper/target`: put `target` into `.gitignore`. Commit `Cargo.lock`, so that every computer builds with the same versions of the crates you use.

## Build and develop

| Command                      | What it does                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bunx @okeru/webview dev`    | builds the helper, and opens the window. Save a file in Rust, and the new helper takes the place of the old one. A mistake is shown over the page |
| `bunx vite build`            | with [`webview()` in `vite.config.ts`](api/config.md#with-vite), it builds the helper, the page and the app                                       |
| `bunx @okeru/webview helper` | builds the helper and writes `@okeru/helper`. For an editor that does not know it yet, and before the page is built by something else than Vite   |

While you develop, the page is loaded again only when a function or a type has changed, or when a mistake is gone. What the helper has in its memory is gone each time.

When the page does not fit to the functions in Rust, the editor shows it, and a build stops. When you change the types of a function while you develop, `okeru-webview dev` also says in the terminal what no longer fits. For this, okeru runs `tsc` or `vue-tsc` where the app has it, and `bun check` otherwise. It looks only at the files that import `@okeru/helper`, and does nothing without a `tsconfig.json`. Svelte files are not looked at: run `svelte-check` for them.

## What goes there and back

| In Rust                              | In TypeScript                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| `String`, `bool`                     | `string`, `boolean`                                                                         |
| integers up to 64 bits, `f32`, `f64` | `number`. Beyond 2<sup>53</sup> it is not exact. `NaN` of Rust is `null`                    |
| `Option<T>`                          | `T \| null`                                                                                 |
| `Vec<T>`, `HashMap<String, T>`       | `Array<T>`, and an object                                                                   |
| `okeru::Bytes`                       | `Uint8Array`. It goes as it is, not as text                                                 |
| `okeru::File`                        | a handle, as the [file dialogs](files.md) give it. In Rust it is a path. Only from the page |
| `okeru::Stream`                      | `ReadableStream`                                                                            |
| `Result<T>`                          | `T`. An error in Rust is an `Error` in the page, with the same text                         |

Write `#[okeru::value]` before a struct or an enum of your own:

```rust
#[okeru::value]
struct Picture {
    file_name: String,
    data: okeru::Bytes,
}
```

In the page this is `{ fileName: string; data: Uint8Array }`.

### Check the values

The types are not only for the editor. Each value is looked at when it arrives in Rust, so what comes from the network, or from a file, cannot get in with another type. `1.5` or `-1` for a `u32`, text for a number, or a field that is missing: each is an error in the page that names the argument, and your function is not called. `NaN` and `Infinity` are an error before they are sent, whatever the type. What the page gives back to Rust is looked at in the same way.

What only you know, such as the largest width, belongs into a type of its own. `try_from` is where it is checked:

```rust
/// From 1 to 8192 pixels.
#[okeru::value]
#[serde(try_from = "u32")]
struct Width(u32);

impl TryFrom<u32> for Width {
    type Error = String;
    fn try_from(width: u32) -> Result<Self, String> {
        match width {
            1..=8192 => Ok(Self(width)),
            _ => Err(format!("{width} is not from 1 to 8192")),
        }
    }
}

#[okeru::function]
fn resize(picture: Picture, width: Width) -> Picture {
    // width.0 is from 1 to 8192
    todo!()
}
```

`resize(picture, 9000)` is now the error `` `width` does not fit: 9000 is not from 1 to 8192 ``. In TypeScript, a `Width` is a `number` with your comment. It works in the same way for text, and within other types.

## Bit by bit

A `Stream` is for what is too large for the memory, or for what comes over time. Whoever sends waits while the other side does not read.

```rust
use okeru::{Bytes, Stream};

#[okeru::value]
enum Step {
    Read { percent: u32 },
    Done { name: String },
}

/// Tells how far it is.
#[okeru::function]
fn import_all(name: String) -> Stream<Step> {
    Stream::new(move |steps| {
        for percent in 0..100 {
            steps.send(Step::Read { percent })?;
        }
        steps.send(Step::Done { name })
    })
}

/// Reads what the page sends, and sends it back in capital letters.
#[okeru::function]
fn upper(text: Stream) -> Stream {
    Stream::new(move |into| {
        for piece in text {
            into.send(Bytes::from(piece?.to_ascii_uppercase()))?;
        }
        Ok(())
    })
}
```

A `Stream` without a type is one of bytes. It also works with `std::io`: `Stream::read_from(file)` sends a file, a stream from the page is a `Read`, and what `Stream::new` gives you is a `Write`.

In the page, both are streams of the web:

```ts
import { upper } from '@okeru/helper';

const response = await fetch('/long.txt');
if (response.body !== null) {
  const text = await upper(response.body);
  console.log(await new Response(text).text());
}
```

## Stop

Each function takes an `AbortSignal` at the end, as `{ signal }`:

```ts
import { countLines } from '@okeru/helper';

declare const file: FileSystemFileHandle;

const stop = new AbortController();
document.querySelector('#stop')?.addEventListener('click', () => {
  stop.abort();
});
const lines = await countLines(file, true, { signal: stop.signal });
```

The call in the page fails at once with an `AbortError`, and Rust goes on. If the function has already returned a stream, it is the stream that ends with this error. For Rust to stop as well, take a `Page` and look at it in long work. The page does not give this one, okeru does:

```rust
#[okeru::function]
fn search(word: String, page: okeru::Page) -> Vec<String> {
    let mut found = vec![];
    for number in 0..1_000_000 {
        if page.is_stopped() {
            break;
        }
        if number.to_string().contains(&word) {
            found.push(number.to_string());
        }
    }
    found
}
```

`is_stopped()` is also true once the page was closed or loaded again.

## Show it with React, Vue or Svelte

What Rust gives you is a plain function that returns a `Promise`, so you can hand it to the library you already use. With TanStack Query:

```tsx
import { search } from '@okeru/helper';
import { useQuery } from '@tanstack/react-query';

function Found({ word }: { word: string }) {
  const { data, error } = useQuery({
    queryKey: ['search', word],
    queryFn: ({ signal }) => search(word, { signal }),
  });
  return <p>{error?.message ?? data?.length}</p>;
}
```

SWR takes it in the same way.

Without such a library, `createTask()` keeps the state for you. When a new call begins, it stops the one before, so an old answer never takes the place of a newer one:

```tsx
import { search } from '@okeru/helper';
import { createTask } from '@okeru/webview/page';
import { useEffect, useState, useSyncExternalStore } from 'react';

function Found({ word }: { word: string }) {
  const [task] = useState(() => createTask((signal, text: string) => search(text, { signal })));
  const { value, error, isRunning } = useSyncExternalStore(task.subscribe, task.get);
  useEffect(() => {
    task.run(word);
    return task.stop;
  }, [task, word]);
  return <p>{isRunning ? '…' : (error?.message ?? value?.length)}</p>;
}
```

The state is `{ isRunning, value, error }`. `value` stays while the next call runs.

In Svelte, a task is a store as it is, so `$task.value` is enough. In Vue, copy the state into a `shallowRef` in `task.subscribe()`.

When the function returns a `Stream`, `value` is the last piece that came, which is what you need to show how far it is. Read the stream yourself when you need every piece.

## Rust calls the page

Tell Rust of the function that the page has. Write `#[okeru::page]`, and `;` instead of a body:

```rust
use okeru::{File, Page, Result};

/// The page asks the person.
#[okeru::page]
fn confirm(question: String) -> bool;

#[okeru::function]
fn empty_file(file: File, page: Page) -> Result<()> {
    if confirm(&page, "Really?".into())? {
        std::fs::write(&file, "")?;
    }
    Ok(())
}
```

Rust gives the `Page` first when it calls the function. It stands for the page that called Rust.

The page says what it does, with `on` before the name:

```ts
import { onConfirm } from '@okeru/helper';

const end = onConfirm((question) => window.confirm(question));
```

- Rust can call only what is written this way, and not any function of the page
- The call goes to the window that called Rust, and not to others. Keep the `Page`, also on another thread, to call that window later
- It is an error in Rust when the page has not said what the function does, when it threw, or when the page is gone. Rust never waits for a page that is not there
- `onConfirm()` gives a function that ends it. When several places have called `onConfirm()`, the last one answers
- A function that returns nothing and takes no stream only tells the page something, so every place that listens gets it. Several parts of a screen can each listen to it
- After the page was loaded again, it is a new page, and the old `Page` stays gone

## The Rust of the page calls the helper

What you write [in Rust for the page](../pwa/rust.md) can call the helper by itself, without any TypeScript in between, and the helper can call it. Take the crate `okeru` there, too, with the feature `page`:

```toml
# search/Cargo.toml
[dependencies]
okeru = { path = "../node_modules/@okeru/webview/rust", features = ["page"] }
wasm-bindgen = "0.2"
web-sys = { version = "0.3", features = ["Navigator", "Window"] }
```

```rust
// search/src/lib.rs
use okeru::{File, Result};

/// That of the helper, as it is written there.
#[okeru::helper]
fn count_lines(file: File, empty: bool) -> usize;

/// The helper asks this one with `language(&page)`.
#[okeru::function]
fn language() -> Option<String> {
    web_sys::window()?.navigator().language()
}

pub async fn all_lines(files: Vec<File>) -> Result<usize> {
    let mut all = 0;
    for file in files {
        all += count_lines(file, true).await?;
    }
    Ok(all)
}
```

- `#[okeru::helper]` is a function of the helper, with `;` instead of a body. The call is `async`, and gives a `Result`
- `#[okeru::function]` is one of the page, which the helper has as `#[okeru::page]`. It may be `async`. Nothing has to say `onConfirm()`
- `Bytes`, `Stream` and your own types with `#[okeru::value]` go both ways. A `File` goes only from the page to the helper, and is made of a handle: `File::from(handle)`, with a `JsValue`
- Read a `Stream` with `while let Some(piece) = stream.next().await`, and make one with `Stream::new(async move |into| { into.send(piece).await })`
- When whoever waits for a call is dropped, the helper is told so, and its `is_stopped()` is true
- The build stops when both sides have not written the same types, name or number of values. Types of your own that both need are best in a crate that both take by its path
- It works in the page, and not in a `Worker`. In a browser each call is an error, so the same crate can be in a PWA

## How it runs

- Each call has a thread of its own. It may take its time, and the others go on
- All windows share one helper. It starts with the first page that uses it, and stays until the app ends. On Windows, an app that is opened a second time has a helper of its own
- When a function panics, only that call fails. When the helper ends, all calls that wait fail with an `InvalidStateError`, and the next call starts it again
- `println!` goes to the terminal of `okeru-webview dev`, and disturbs nothing

## What it may do

Only this app reaches the helper: pages of other sites in a frame cannot call it, and a page can never name the path of a file. A `File` is one that the person chose, or one that [the app may reach](disk.md).

The helper itself **can do whatever the person can do on the computer**, and a mistake in the page can call it too. So make functions with one task each, and none that runs any command. Take files as `File`, and not as a `String` with a path.

## How fast it is

Measured on Linux with four cores, with the sum of all bytes. Your computer will be faster or slower, but the columns stay apart about as far:

| Bytes given | Rust in the helper | Rust as WebAssembly in the page |
| ----------- | ------------------ | ------------------------------- |
| 1 MB        | 5 ms               | under 1 ms                      |
| 10 MB       | 22 ms              | 4 ms                            |
| 64 MB       | 132 ms             | 37 ms                           |

A call with a small value takes 0.35 ms there and back, and one into WebAssembly far less than a thousandth of that. So:

- **[WebAssembly](../pwa/rust.md)** for work on what the page has already, and for many small calls. It also runs in a browser
- **The helper** for files, programs, devices and libraries of the system, and for long work on many cores. Give it a `File` instead of the bytes: it then reads the file by itself, and nothing has to go through the page
