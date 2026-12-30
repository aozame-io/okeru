# FAQ

## The command does not make an app

| It says                               | Do this                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `--id is missing`                     | give the app a name of its own, such as `--id io.example.app`                                     |
| `the id is to be like io.example.app` | use letters, digits and `-`, with at least one dot                                                |
| `… has no index.html`                 | build first, and name the folder of the build                                                     |
| `there is no folder …`                | the folder or the command is written wrong, or the app is not built yet                           |
| `there is no built app here`          | build first. If the folder has another name than `dist`, `build` or `out`, write it before `--id` |
| `the app has no name`                 | write a `<title>` into `index.html` ([Install](install.md#what-the-build-has-to-have))            |
| `… has other things in it`            | `--out` names a folder that okeru did not make. Choose a new one                                  |
| `there is no window for …`            | the package has none for this system and processor                                                |
| `there is no app in …`                | make the app before the installer                                                                 |

## The window stays empty

The build is made for a folder such as `/my-app/`. Build for `/` (`base: '/'` in Vite). To look at the page while it is an app, open the same build with `bunx vite preview` first: what fails there fails here too.

## My server refuses what the app asks

Your server has to stand in [`connect`](connect.md). The page comes from `app://localhost`, and on Windows from `http://app.localhost`. Your server has to allow both (CORS). Cookies of your server are those of another site to this page, so a token in a header is the safer way to [sign in](signing-in.md).

For a server that you cannot change, there is [`appFetch()`](fetch.md).

## Something works in the browser and not here

What comes from another site has to stand in [`connect`](connect.md): fonts, scripts, pictures and pages in an `<iframe>` as well. It may also be that the app has to [say that it uses it](permissions.md), or that it is one of the things that [do not work](limits.md).

## What people stored is gone

The `--id` was changed. Give the app its old one again, and it is back. [What the app stores](storage.md) has the other cases.

## Can one build be for the browser and for the window?

Yes. Give the same folder to both. The service worker of [`@okeru/pwa`](../pwa/index.md) is not started in the window, and the functions of `@okeru/webview/page` do nothing in a browser. `isInWindow()` tells them apart.

## Can it have a server or run commands?

Commands: yes, when the app says so. It can [run commands and open a terminal](commands.md). A server is a program that you begin this way, and it has to be on the computer already, or come with the app as [a program of your own](helper.md). What is left out is in [Limitations](limits.md).

## Why no Electron or Tauri?

`@okeru/webview` is for a web app that is finished already: one command, without a second project, and without a browser in the download. A task that the web cannot do can go into [functions in Rust](rust.md) or [a program of your own](helper.md), like a sidecar in Tauri. If your code has to reach into the window itself, or if most of the app is native, take one of these. Build times and sizes are in [Compared with Tauri and Electron](compare.md).

## Does it work on phones?

No. It is for macOS, Windows and Linux. On phones, people install the app from the browser with [`@okeru/pwa`](../pwa/index.md), and [`@okeru/mobile`](../mobile/index.md) makes apps for the stores.
