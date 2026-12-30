# Development

With Vite, you can write the page while it is in the window of the app:

```sh
bunx @okeru/webview dev
```

This runs the Vite of the folder and opens the window. What you save is there at once, as in the browser, and the page keeps its state where Vite can do that. Close the window to end.

The page has all that it has in the finished app: [files](files.md), [menus](menus.md), [the tray](tray.md) and what you [allow](permissions.md). In the browser, much of that is missing.

[Functions in Rust](rust.md) are built with it, and built again when you save.

The id comes from [okeru.config.ts](api/config.md), from `webview()` in `vite.config.ts`, or from `--id`.

## Look into the page

- On Windows and Linux, right-click the page and choose **Inspect** or **Inspect Element**
- On macOS 13.3 or later, open Safari and choose the app under **Develop**. Safari shows that menu after you turn it on in its settings, under **Advanced**

The finished app has none of this.

## Another server for the app

On your website, `/api/items` is enough. In the finished app, the address of the server has to stand before it. Put it into a file that Vite reads only for the app:

```sh
# .env.app
VITE_API=https://api.example.com
```

```ts
// src/api.ts
/// <reference types="vite/client" />

const server: string = import.meta.env['VITE_API'] ?? '';

export const api = (path: string, init?: RequestInit) => fetch(`${server}${path}`, init);
```

Build the app with `vite build --mode app`, and write the server into [`connect`](connect.md). With `dev` and on the website, the variable is empty, and `server.proxy` answers as before.

## What is different from the finished app

- It is an app of its own: its id ends in `.dev`. What it stores is apart from the finished app, and both can be open at once
- Name, icon, kinds of files and `allow` are read when it opens. After you change them, run the command again
- It does not look for [newer versions](updates.md). Try these with two finished apps
- Servers on your computer can be reached without [`connect`](connect.md). In the finished app, every server has to be in it
- What only the server of Vite answers, such as `server.proxy`, is not in the finished app. Call the full address of your server there
- A Content Security Policy in the page is loosened for what Vite needs. Look at the finished app too, before you hand it out
- `server.host`, `server.port` and `server.open` of Vite are not used, and `server.https` is an error

The finished app does not know of a server: `vite build` and `okeru-webview` never write one into it, and `okeru-webview installer` does not take an app of `dev`.

`dev` is for apps that Vite serves. With other tools, look at the page in the browser, and [make the app](first-app.md#4-open-it-in-its-window) to see it in its window.
