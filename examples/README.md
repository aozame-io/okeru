# Examples

Small apps, each with one use of okeru at its center. The words on their screens are Japanese.

| App                  | Made with     | What to look at                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [check](check)       | hono/jsx      | tries okeru on a real phone, step by step: installing, offline, updates, sharing, the screen, and links opened inside LINE                                                                                                                                                                                                                                                                                                                                   |
| [memo](memo)         | Svelte        | writing without a network, and an update that waits for a press ([App.svelte](memo/src/App.svelte))                                                                                                                                                                                                                                                                                                                                                          |
| [timer](timer)       | Vue           | `keepAwake()` while it runs, and how to install in each browser ([App.vue](timer/src/App.vue))                                                                                                                                                                                                                                                                                                                                                               |
| [album](album)       | React         | `onReceived()` with pictures from the share menu ([App.tsx](album/src/App.tsx), [manifest](album/public/manifest.webmanifest))                                                                                                                                                                                                                                                                                                                               |
| [reader](reader)     | Astro         | a site of many pages, of which only those that were seen are kept ([finish.js](reader/finish.js))                                                                                                                                                                                                                                                                                                                                                            |
| [budget](budget)     | hono/jsx      | several pages in one file, a form and settings ([PwaNotices.tsx](budget/src/PwaNotices.tsx))                                                                                                                                                                                                                                                                                                                                                                 |
| [todo](todo)         | React         | the number of open tasks on the icon ([useTasks.ts](todo/src/useTasks.ts))                                                                                                                                                                                                                                                                                                                                                                                   |
| [calendar](calendar) | Preact        | `shortcuts` on a long press of the icon ([App.tsx](calendar/src/App.tsx), [manifest](calendar/public/manifest.webmanifest))                                                                                                                                                                                                                                                                                                                                  |
| [editor](editor)     | React, Rust   | a desktop app with `@okeru/webview`: a small code editor, with a search in WebAssembly ([search.ts](editor/src/search/search.ts)) files in a folder ([folder.ts](editor/src/folder.ts)), and what is not saved yet stays when it is closed ([kept.ts](editor/src/kept.ts)). It has a terminal too ([terminal.ts](editor/src/terminal.ts)), and a tab can be dragged out into a window of its own, or to another window ([windows.ts](editor/src/windows.ts)) |
| [photo](photo)       | Rust (Leptos) | a desktop app whose whole screen is made in Rust: the buttons, the picture and its colours ([main.rs](photo/ui/src/main.rs)). It calls `setMenu()` of okeru from Rust ([menu.rs](photo/ui/src/menu.rs)), and what you save in Rust is in the window in about two seconds ([rust.ts](photo/rust.ts))                                                                                                                                                          |

The screens of check, album, budget, todo, calendar and editor are made of the components of
[Najimu](https://github.com/aozame-io/najimu/tree/main/packages/ui). In budget, todo and calendar, `PwaNotices.tsx` shows what `startPwa()`
says (an update, no network, how to install) with its `Notice`.

## The catalog

[catalog](catalog) shows the parts of these screens with [Soroe](https://github.com/aozame-io/soroe), one state at a
time. It has one catalog for each of hono/jsx, React, Preact, Vue and Svelte, and the first one lists the others in its sidebar. In it,
[a stand-in for `@okeru/pwa`](catalog/shared/pwa.ts) takes the place of the real one, so that a story can say
`showPwa({ ready: true })`.

| Command                  | What it does                                                               |
| ------------------------ | -------------------------------------------------------------------------- |
| `mise run catalog`       | opens the catalog of hono/jsx. For another one: `mise run catalog -- vue`  |
| `mise run catalog:build` | builds all of them into `examples/.catalog`                                |
| `mise run test:catalog`  | draws every story in Chrome, runs what it does, and looks at accessibility |

A pull request that touches these apps gets a catalog of its own, beside the one from before the change.

## Running them

They are files only, without a server, so sending later (`resend`) and notifications are not in them.

`mise run examples` builds all of them but editor and photo into `examples/.site`. To work on one, run `bun install` in this
folder after `mise run build`, and then `bun run dev` in the folder of the app. They take okeru from
this repository (`file:../../packages/pwa`); in an app of your own, install `@okeru/pwa`.

editor and photo open in a window of their own. One command at the top of this repository does all it takes, Rust included:

| Command                | What it does                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `mise run editor`      | opens the editor. What you save in its folder is in the window at once                                         |
| `mise run photo`       | opens photo, in the same way. Save a file of `ui/src`, and the window shows it, or the mistake that Rust found |
| `mise run editor:app`  | makes the app in `editor/native`, and its installer in `editor/release`, for the system that this runs on      |
| `mise run photo:app`   | the same for photo                                                                                             |
| `mise run test:editor` | tries the editor in a real window                                                                              |
| `mise run test:photo`  | tries photo in a real window                                                                                   |

The first time takes a few minutes, for the window is built from Rust, and for photo the tool wasm-bindgen too. On Windows, the installer
needs [NSIS](https://nsis.sourceforge.io): `winget install NSIS.NSIS`.

The buttons of photo have the styles of Najimu, without the components, which are JavaScript.
