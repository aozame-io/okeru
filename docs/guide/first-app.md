# Your first app

You make a small app with Vite, and open it with the server switched off. You need Node 22.12 or later.

## 1. Make an app

```sh
npm create vite@latest my-app -- --template vanilla-ts
cd my-app
npm install
```

## 2. Add okeru

> [!IMPORTANT]
> okeru is not on npm yet, so **do not run `npm install okeru`**: that is another name, and a package
> of it would be somebody else's. Make the package yourself, beside `my-app`. [mise](https://mise.jdx.dev) brings the
> tools it needs:
>
> ```sh
> cd ..
> git clone https://github.com/aozame-io/okeru
> cd okeru
> mise trust
> mise install
> npm pack
> ```

Back in `my-app`:

```sh
cd ../my-app
npm install -D ../okeru/okeru-okeru-0.0.0.tgz
```

Put a square picture of 1024x1024 named `icon.png` beside `package.json`. Every icon is made of it.

Make a `vite.config.ts` beside it:

```ts
// vite.config.ts
import { okeru } from '@okeru/okeru/vite';

export default { plugins: [okeru()] };
```

And add this to the end of `src/main.ts`:

```ts
import { startPwa } from '@okeru/okeru';

startPwa();
```

## 3. Try it without a network

```sh
npm run build
npx vite preview
```

The build says how many files are kept. Open <http://localhost:4173>, wait a moment, and then **stop the
server** with Ctrl+C. Reload the page: it is still there.

`npm run dev` is for writing code and never works offline. Build and preview to look at that.

## 4. Install it

Start `npx vite preview` again. Chrome and Edge show an install button in the address bar. The app opens in
a window of its own, with your icon.

## 5. Change it

Change the text in `src/main.ts`, build again, and reload the page while the preview runs. The first reload
still shows the old text, because the app opens from the device and looks for a new version afterwards. The
second one shows the new text. [Updates](updates.md) tells how to show people a button for it.

## 6. Put it online

Upload `dist` to any host with **HTTPS**. Browsers allow all of this only with HTTPS and on `localhost`, so
the address of your computer in the home network (`http://192.168…`) does not work on a phone.

Next: [choose what is there without a network](offline.md), or [add an install button](installing.md).
