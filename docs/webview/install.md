# Install

Add the package to the project as a development dependency.

```sh
bun add -d @okeru/webview@alpha
```

If a command here has a tag such as `@alpha`, keep it: this guide describes that version. Without the tag, you get the latest stable release, which does not have everything that is described here.

It has the windows for all systems in it, about 8 MB together. Your app gets only the one for the system you make it on. For npm, see [With npm](#with-npm).

## What the build has to have

| In the folder                             | What it is for                                                                                                                                                                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.html`                              | the page the window opens                                                                                                                                                                                                                                                       |
| `manifest.webmanifest` or `manifest.json` | not needed. `name` for the name, `short_name` for the names of files, if there is one, `icons` for the icon, `background_color` for the window until the page is there, `file_handlers` for the kinds of files it opens, `protocol_handlers` for the [links](links.md) it opens |

Without a manifest, or for what it does not say, the same is taken as in [`@okeru/pwa`](../pwa/index.md):

- **The name** is the `<title>` of `index.html`, or else the name in `package.json`
- **The icon** is made of `icon.svg`, `icon.png` or another picture in `public` (`static` in SvelteKit). The kinds, and which one is taken, are [those of `@okeru/pwa`](../pwa/name-and-icon.md#the-icon). Another place can be said as [`icon`](api/config.md)

An icon in the manifest has to be a PNG.

For a page that is dark where the system is, say the other colour in `color_scheme_dark`, as the [web app manifest](https://www.w3.org/TR/appmanifest/) has it. The window looks at the system each time it opens:

```json
{
  "background_color": "#ffffff",
  "color_scheme_dark": { "background_color": "#1b1b1f" }
}
```

Build for `/`, not for a folder such as `/my-app/`.

## Make the app

```sh
bun run build
bunx @okeru/webview --id io.example.app
```

The folder of your build is found by itself, such as `dist`, `build` or `out`. To name another one, write it first: `bunx @okeru/webview www --id io.example.app`. The app is written into `native`, for the system that you run this on:

| System  | What is in `native`                                                    |
| ------- | ---------------------------------------------------------------------- |
| macOS   | `<name>.app`, for Macs with Apple silicon                              |
| Windows | `<name>.exe` and what belongs to it. Hand out the whole folder         |
| Linux   | the program `<name>` and what belongs to it. Hand out the whole folder |

Add `native` and `release` to `.gitignore`.

When the options become many, put them into [okeru.config.ts](api/config.md). With Vite, [a plugin](api/config.md#with-vite) makes the app at the end of the build.

> [!IMPORTANT]
> `--id` is what the app is called among all apps, such as `io.example.app`. Never change it after you handed the app out: what the app stores is found by it, and people would lose sight of what they made.

> [!IMPORTANT]
> The page connects to no server until you write it down. If your app calls an API, or loads fonts, scripts or pictures from another site, add those to [`connect`](connect.md).

## The version

All [packages of okeru](../pwa/install.md#packages) are released at the same time under the same version, and you can use each without the others. Before 1.0.0, names may still change, but only in a version such as 0.2.0. [What's new](whats-new.md) lists what came with each version.

## With npm

The commands of this guide are for [Bun](https://bun.sh). With npm, and Node 22.12 or later, they are:

| Bun                   | npm                                                       |
| --------------------- | --------------------------------------------------------- |
| `bun add -d <name>`   | `npm install -D <name>`                                   |
| `bun install`         | `npm install`                                             |
| `bun run build`       | `npm run build`                                           |
| `bunx @okeru/webview` | `npx @okeru/webview`                                      |
| `bun create vite app` | `npm create vite@latest app`, and `--` before its options |
