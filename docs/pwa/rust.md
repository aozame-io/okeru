# Rust in the page

Where TypeScript is too slow, write a function in Rust. okeru builds it into WebAssembly together with the app, and the page calls it as if it were its own.

You need Rust on your computer: [rustup.rs](https://rustup.rs). The people who use the app need nothing.

## Begin

Make a folder beside `package.json`, here `search`, with these two files:

```toml
# search/Cargo.toml
[package]
name = "search"
version = "0.1.0"
edition = "2024"

[lib]
crate-type = ["cdylib"]

[dependencies]
wasm-bindgen = "0.2"
```

```rust
// search/src/lib.rs
use wasm_bindgen::prelude::*;

/// How many lines have the word in them.
#[wasm_bindgen(js_name = countLines)]
pub fn count_lines(text: &str, word: &str) -> u32 {
    text.lines().filter(|line| line.contains(word)).count() as u32
}
```

Name the folder in the settings, above `pwa` and `webview`, for it is for both. You do this once, and the folder may have any name:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/pwa/config';

export default defineConfig({
  wasm: ['search'],
});
```

Then call it:

```ts
import { countLines } from '@okeru/wasm/search';

const count = countLines('one\ntwo\none more', 'one');
```

From now on you write only the function in Rust and its call: the types, and what editors suggest, follow each time you save, while `bunx vite` runs.

There is nothing to load or to start before: the `import` waits until the WebAssembly is ready. You do not install `@okeru/wasm`. okeru writes it into `node_modules` when it builds, with the types and your comments, so there is no generated code among yours. Rust builds into `search/target`: put `target` into `.gitignore`. Commit `Cargo.lock`, so that every computer builds with the same versions of the crates you use.

What can go there and back is what [wasm-bindgen](https://wasm-bindgen.github.io/wasm-bindgen/reference/types.html) can: numbers, text, `&[u8]` and `Vec<u8>` for a `Uint8Array`, structs of your own as classes, and async functions.

## Check the values

When the page does not fit to the functions in Rust, the editor shows it, and a build stops. When you change the types of a function while you develop, the development server of Vite also says in the terminal what no longer fits.

TypeScript cannot know what comes from the network or from a file. So okeru looks at each value before Rust gets it, also in the app that you hand out. `-1`, `1.5`, `NaN` or text for a `u32`, or `256` for a `u8`: each is an error that names the argument, such as `` `radius` does not fit: invalid value: integer `-1`, expected u32 ``. A `JsValue` is anything, and is not looked at.

This takes a few billionths of a second for a number, and about 5 ms for an `Array` with a million of them. For a list such as `Vec<u32>`, a `Uint32Array` is faster.

What only you know, such as the largest radius, you check by yourself. An `Err` is thrown as an `Error` in the page:

```rust
/// Makes a picture softer.
#[wasm_bindgen]
pub fn blur(radius: u32) -> Result<u32, JsError> {
    if !(1..=100).contains(&radius) {
        return Err(JsError::new("the radius is from 1 to 100"));
    }
    Ok(radius)
}
```

## Build and develop

The [plugin of Vite](install.md) does it all, and so does [`webview()`](../webview/api/config.md#with-vite) of `@okeru/webview`. With both of them, it is built once.

| Command           | What it does                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| `bunx vite`       | builds the crates first. Save a file in Rust, and the page is loaded again with it. A mistake is shown over the page |
| `bunx vite build` | builds them for speed, then the page. It stops when the page no longer fits to the functions in Rust                 |
| `bunx okeru wasm` | builds only the crates. Run it before a build without the plugin, such as `bunx okeru wasm && bunx next build`       |

- The very first build takes some minutes more. The program `wasm-bindgen` is built then, in the version that your crate uses, and kept for all your apps in `~/.cargo/okeru`
- For the look at the types, okeru runs `tsc` or `vue-tsc` where the app has it, and `bun check` otherwise. It looks only at the files that import `@okeru/wasm`, and does nothing without a `tsconfig.json`. Svelte files are not looked at: run `svelte-check` for them
- A crate may take others by their path, such as one that the page and the [helper](../webview/rust.md) share. They are looked at while you develop, too
- Tried with Vite, Next.js (`output: 'export'`) and SvelteKit. The module can be imported in a page that a server draws, but call its functions only in the browser

## In a worker

Long work belongs in a `Worker`, so that the page keeps answering. The import is the same there:

```ts
// count.ts
import { countLines } from '@okeru/wasm/search';

addEventListener('message', ({ data }: MessageEvent<string>) => {
  postMessage(countLines(data, 'one'));
});
```

```ts
const worker = new Worker(new URL('count.ts', import.meta.url), { type: 'module' });
worker.addEventListener('message', ({ data }: MessageEvent<number>) => {
  console.log(data);
});
worker.postMessage('one\ntwo');
```

What is sent before the WebAssembly is ready waits, and nothing is lost. Each worker has a memory of its own.

A function that is not `async` gives a plain value and no `Promise`, so in React, Vue and Svelte you call it where you draw. For what an `async` function, a worker or a stream gives you, [`createTask()`](api/page.md) keeps the state.

## The whole app in Rust

Frameworks such as [Leptos](https://leptos.dev) draw the page from Rust. Leave out `[lib]`, write a `src/main.rs`, and let `index.html` only start it, here from the folder `ui`:

```html
<script type="module">
  import '@okeru/wasm/ui';
</script>
```

The sample [photo](https://github.com/aozame-io/okeru/tree/main/examples/photo) is made this way.

## Good to know

- Offline, it works like all other files of the app. For more than 5 MB, [name it in `needs`](big-files.md)
- With a Content Security Policy, it needs `script-src 'self' 'wasm-unsafe-eval'`
- Rust in the page can do what a page can do, and no more. For files, programs and devices of the computer, there are [functions in Rust](../webview/rust.md) beside the page, in `@okeru/webview`
