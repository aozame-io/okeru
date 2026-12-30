# Your first app

You make a small app with Vite, and open it with the server switched off. You need [Bun](https://bun.sh), or [npm](install.md#with-npm).

## 1. Make an app

```sh
bun create vite my-app --template vanilla-ts
cd my-app
bun install
```

## 2. Add okeru

```sh
bun add -d @okeru/pwa@alpha
```

If the command has a tag such as `@alpha`, keep it: this guide describes that version. Without the tag, you get the latest stable release, which does not have everything that is described here.

The name is `@okeru/pwa`. The command it brings is `okeru`.

Put a picture for the icon into the folder `public`: an SVG named `icon.svg`, or a square picture of 1024x1024 named `icon.png`. Every icon is made of it. If you have none at hand, take the one that came with the project:

```sh
cp public/favicon.svg public/icon.svg
```

Make a `vite.config.ts` beside `package.json`:

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

And add this to the end of `src/main.ts`:

```ts
import { startPwa } from '@okeru/pwa';

startPwa();
```

## 3. Try it without a network

```sh
bun run build
bunx vite preview
```

The build says how many files are kept. Open <http://localhost:4173>, wait a moment, and then **stop the
server** with Ctrl+C. Reload the page: it is still there.

`bun run dev` is for writing code and never works offline. Build and preview to look at that.

## 4. Install it

Start `bunx vite preview` again. Chrome and Edge show an install button in the address bar. The app opens in
a window of its own, with your icon.

## 5. Change it

Change the text in `src/main.ts`, build again, and reload the page while the preview runs. The first reload
still shows the old text, because the app opens from the device and looks for a new version afterwards. The
second one shows the new text. [Updates](updates.md) tells how to show people a button for it.

## 6. Put it online

Upload `dist` to any host with **HTTPS**. Browsers allow all of this only with HTTPS and on `localhost`, so
the address of your computer in the home network (`http://192.168…`) does not work on a phone. Then let okeru look at what the host makes of it:

```sh
bunx okeru doctor https://your-app
```

Next: [choose what is there without a network](offline.md), or [add an install button](install-button.md).
