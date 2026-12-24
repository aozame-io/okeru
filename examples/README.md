# Examples

Small apps, each with one use of okeru at its center. The words on their screens are Japanese.

| App              | Made with | What to look at                                                                                                                |
| ---------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| [check](check)   | hono/jsx  | tries okeru on a real phone, step by step: installing, offline, updates, sharing, the screen, and links opened inside LINE     |
| [memo](memo)     | Svelte    | writing without a network, and an update that waits for a press ([App.svelte](memo/src/App.svelte))                            |
| [timer](timer)   | Vue       | `keepAwake()` while it runs, and how to install in each browser ([App.vue](timer/src/App.vue))                                 |
| [album](album)   | React     | `onReceived()` with pictures from the share menu ([App.tsx](album/src/App.tsx), [manifest](album/public/manifest.webmanifest)) |
| [reader](reader) | Astro     | a site of many pages, of which only those that were seen are kept ([finish.js](reader/finish.js))                              |

They are files only, without a server, so sending later (`resend`) and notifications are not in them.

`mise run examples` builds all of them into `examples/.site`. To work on one, run `bun install` in this
folder after `mise run build`, and then `bun run dev` in the folder of the app. While okeru is not on npm
they take it from this repository (`file:../..`); in an app of your own, write its version.
