# WebAssembly and workers

okeru is only the way to the outside of the window: files, menus, notifications. The app itself is TypeScript and, where that is too slow, WebAssembly. Both are what they are on the web, and nothing has to be allowed for them.

```ts
const { instance } = await WebAssembly.instantiateStreaming(fetch('/search.wasm'));
```

In Rust, you need not even that line: okeru [builds it with the app](../pwa/rust.md), and the page imports its functions with their types.

- Long work belongs in a `Worker`, so that the window keeps answering. The functions of `@okeru/webview/page` work only in the page: read a file there, and send what is in it to the worker
- Several workers can share a job without sharing memory. Give each its own files, or its own part of one
- With a Content Security Policy, WebAssembly needs `script-src 'self' 'wasm-unsafe-eval'`

## Several threads in one memory

Some WebAssembly, such as what Emscripten builds with `-pthread` or Rust with `wasm-bindgen-rayon`, shares one memory between its workers. It needs `SharedArrayBuffer`, which the app asks for when it is made:

```sh
bunx @okeru/webview dist --id io.example.app --allow threads
```

- Look for `typeof SharedArrayBuffer === 'function'`, not for `crossOriginIsolated`, which stays `false` on macOS and Linux. Some libraries look at the latter, and then use one thread
- On Windows, pages of other sites no longer show in an `<iframe>`, unless they say that they may (`Cross-Origin-Embedder-Policy`). Pictures from other sites are fetched without cookies
- On macOS, this rests on a setting of WebKit that Apple does not document. It works on macOS 15. Keep a way to do the work in one thread, for the day it does not
- In a browser, it is the server that has to send the headers `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`
