# Examples

Small apps, each with one use of okeru at its center. The words on their screens are Japanese.

| App                  | Made with     | What to look at                                                                                                                                                                                                                                                                                                                           |
| -------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [check](check)       | hono/jsx      | tries okeru on a real phone, step by step: installing, offline, updates, sharing, the screen, and links opened inside LINE                                                                                                                                                                                                                |
| [memo](memo)         | Svelte        | writing without a network, and an update that waits for a press ([App.svelte](memo/src/App.svelte))                                                                                                                                                                                                                                       |
| [timer](timer)       | Vue           | `keepAwake()` while it runs, and how to install in each browser ([App.vue](timer/src/App.vue))                                                                                                                                                                                                                                            |
| [album](album)       | React         | `onReceived()` with pictures from the share menu ([App.tsx](album/src/App.tsx), [manifest](album/public/manifest.webmanifest))                                                                                                                                                                                                            |
| [reader](reader)     | Astro         | a site of many pages, of which only those that were seen are kept ([finish.js](reader/finish.js))                                                                                                                                                                                                                                         |
| [budget](budget)     | hono/jsx      | several pages in one file, a form and settings ([PwaNotices.tsx](budget/src/PwaNotices.tsx))                                                                                                                                                                                                                                              |
| [todo](todo)         | React         | the number of open tasks on the icon ([useTasks.ts](todo/src/useTasks.ts))                                                                                                                                                                                                                                                                |
| [calendar](calendar) | Preact        | `shortcuts` on a long press of the icon ([App.tsx](calendar/src/App.tsx), [manifest](calendar/public/manifest.webmanifest))                                                                                                                                                                                                               |
| [editor](editor)     | React, Rust   | a desktop app with `@okeru/webview`: a small code editor, with a search in WebAssembly ([search.ts](editor/src/search/search.ts)) files in a folder ([folder.ts](editor/src/folder.ts)), and what is not saved yet stays when it is closed ([kept.ts](editor/src/kept.ts)). It has a terminal too ([terminal.ts](editor/src/terminal.ts)) |
| [photo](photo)       | Rust (Leptos) | a desktop app whose whole screen is made in Rust: the buttons, the picture and its colours ([main.rs](photo/ui/src/main.rs)). It calls `setMenu()` of okeru from Rust ([menu.rs](photo/ui/src/menu.rs)), and what you save in Rust is in the window in about two seconds ([rust.ts](photo/rust.ts))                                       |

The screens of check, album, budget, todo, calendar and editor are made of the components of
[Najimu](https://github.com/aozame-io/najimu/tree/main/packages/ui). In budget, todo and calendar, `PwaNotices.tsx` shows what `startPwa()`
says (an update, no network, how to install) with its `Notice`.

They are files only, without a server, so sending later (`resend`) and notifications are not in them.

`mise run examples` builds all of them but editor and photo into `examples/.site`. To work on one, run `bun install` in this
folder after `mise run build`, and then `bun run dev` in the folder of the app. They take okeru from
this repository (`file:../../packages/pwa`); in an app of your own, install `@okeru/pwa`.

editor opens in a window of its own, and needs Rust for its search. After `mise run build:webview`, run `bun run app` in its folder, and open
`native/editor`. `mise run test:editor` tries it in a real window.

photo opens in a window too, and needs Rust. After `mise run build:webview`, run `bun run dev` in its folder to work on it: save a file
of `ui/src`, and the window shows it, or the mistake that Rust found. `bun run app` makes `native/photo`. The first time takes a few
minutes, for the tool wasm-bindgen is built too. Its buttons have the styles of Najimu, without the components, which are JavaScript.
`mise run test:photo` tries it in a real window.
