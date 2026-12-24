# Examples

Small apps, each with one use of okeru at its center. The words on their screens are Japanese.

| App                  | Made with | What to look at                                                                                                                |
| -------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| [check](check)       | hono/jsx  | tries okeru on a real phone, step by step: installing, offline, updates, sharing, the screen, and links opened inside LINE     |
| [memo](memo)         | Svelte    | writing without a network, and an update that waits for a press ([App.svelte](memo/src/App.svelte))                            |
| [timer](timer)       | Vue       | `keepAwake()` while it runs, and how to install in each browser ([App.vue](timer/src/App.vue))                                 |
| [album](album)       | React     | `onReceived()` with pictures from the share menu ([App.tsx](album/src/App.tsx), [manifest](album/public/manifest.webmanifest)) |
| [reader](reader)     | Astro     | a site of many pages, of which only those that were seen are kept ([finish.js](reader/finish.js))                              |
| [budget](budget)     | hono/jsx  | several pages in one file, a form and settings ([PwaNotices.tsx](budget/src/PwaNotices.tsx))                                   |
| [todo](todo)         | React     | the number of open tasks on the icon ([useTasks.ts](todo/src/useTasks.ts))                                                     |
| [calendar](calendar) | Preact    | `shortcuts` on a long press of the icon ([App.tsx](calendar/src/App.tsx), [manifest](calendar/public/manifest.webmanifest))    |

The screens of check, album, budget, todo and calendar are made of the components of
[Soroe UI](https://github.com/aozame-io/soroe/tree/main/packages/ui). In the last three, `PwaNotices.tsx` shows what `startPwa()`
says (an update, no network, how to install) with its `Notice`.

They are files only, without a server, so sending later (`resend`) and notifications are not in them.

`mise run examples` builds all of them into `examples/.site`. To work on one, run `bun install` in this
folder after `mise run build`, and then `bun run dev` in the folder of the app. While okeru is not on npm
they take it from this repository (`file:../..`); in an app of your own, write its version.
