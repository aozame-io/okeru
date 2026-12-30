# Install

Add okeru to the project as a development dependency.

```sh
bun add -d @okeru/pwa@alpha
```

If a command here has a tag such as `@alpha`, keep it: this guide describes that version. Without the tag, you get the latest stable release, which does not have everything that is described here.

The package is called `@okeru/pwa`, and the command it brings is called `okeru`. If you have no project yet, begin with [Your first app](first-app.md). For npm, see [With npm](#with-npm).

## Set it up

1. **Add a picture.** Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public` (`static` in SvelteKit). [Every icon](name-and-icon.md#the-icon) is made of it
2. **Finish the build.** With Vite it is a plugin, as below. For the others, see [Frameworks](frameworks/index.md)
3. **Start it in the page**, once, in code that runs in the browser

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

```ts
import { startPwa } from '@okeru/pwa';

startPwa();
```

If nothing in the app calls `startPwa()`, the build adds a small script that starts the service worker. The app then works offline all the same. You need the call to know [when a new version is here](updates.md), or to offer [a button to install](install-button.md).

Options go into the plugin, or into [okeru.config.ts](api/config.md). None is needed to begin.

Then build, and see whether everything is right:

```sh
bunx okeru doctor
```

## What it writes

These files are added to the folder of your build. An icon you made yourself stays as it is, and a manifest only gets what it lacks. `sw.js` is always the one of okeru.

| File                                  | What it is                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| `manifest.webmanifest`                | the name, the colours and the icons ([how to choose them](name-and-icon.md)) |
| `icon-192.….png`, `icon-512.….png`    | the icons                                                                    |
| `icon-maskable-512.….png`             | the one that Android cuts to a form                                          |
| `apple-touch-icon.png`, `favicon.ico` | for iPhones, and for the tab                                                 |
| `sw.js`                               | the service worker                                                           |
| `okeru-start.js`                      | only when nothing calls `startPwa()`                                         |

Do not commit them. They are made anew with every build.

## Packages

| Package on npm                                                   | What it is for                                                                    |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [`@okeru/pwa`](https://www.npmjs.com/package/@okeru/pwa)         | an app that is installed from the browser, and works offline                      |
| [`@okeru/webview`](https://www.npmjs.com/package/@okeru/webview) | an app that you hand out as a file, in [a window of its own](../webview/index.md) |
| [`@okeru/mobile`](https://www.npmjs.com/package/@okeru/mobile)   | an app for iPhone, iPad and Android, for [the stores](../mobile/index.md)         |

You can use each without the others. All three are released at the same time under the same version. `@okeru/pwa` was called `@okeru/okeru` up to 0.1.0-alpha.2.

### Pre-releases

Before 1.0.0, names may still change, but only in a version such as 0.2.0. [What's new](whats-new.md) lists what came with each version. Versions before a release get a tag of their own:

```sh
bun add -d @okeru/pwa@rc      # about to become a release
bun add -d @okeru/pwa@beta    # complete, still being tested
bun add -d @okeru/pwa@alpha   # the names may still change
```

A tag may not be there at the moment. This lists the ones there are:

```sh
bun info @okeru/pwa dist-tags
```

## In an app that is published already

If the app has a service worker of vite-plugin-pwa, next-pwa or your own, people have it on their devices. Read [Move from another library](moving.md) before you publish.

## With npm

The commands of this guide are for [Bun](https://bun.sh). With npm, and Node 22.12 or later, they are:

| Bun                   | npm                                                       |
| --------------------- | --------------------------------------------------------- |
| `bun add -d <name>`   | `npm install -D <name>`                                   |
| `bun install`         | `npm install`                                             |
| `bun run build`       | `npm run build`                                           |
| `bunx okeru`          | `npx okeru`                                               |
| `bun create vite app` | `npm create vite@latest app`, and `--` before its options |
