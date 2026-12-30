# @okeru/webview

Makes a web app an app that opens in a window of its own, on macOS, Windows and Linux.

The app stays as it is. Its pages are shown by the web view that the system already has, so no browser is packed with
it, and the window itself is about 3 MB. You need no Rust, and a settings file only if you want one.

**[Guide](https://aozame-io.github.io/okeru/webview/)** · **[ガイド（日本語）](https://aozame-io.github.io/okeru/ja/webview/)**

## Start

```sh
bun add -d @okeru/webview@alpha
bunx @okeru/webview --id io.example.app
```

The app of the folder your build wrote, such as `dist`, comes into `native`, for the system you run this on. Its name is the `<title>` of
the page, and its icon is made of `public/icon.svg`, `icon.png` or another picture. A web app manifest can say more, such as the kinds of files it opens.

For an installer (`.dmg`, `-setup.exe` or `.deb`, for the system you run this on):

```sh
bunx @okeru/webview installer native
```

The options can be in [`okeru.config.ts`](https://aozame-io.github.io/okeru/webview/api/config) or `okeru.config.toml` instead. With Vite, a plugin makes the app at
the end of the build:

```ts
// vite.config.ts
import { webview } from '@okeru/webview/vite';

export default { plugins: [webview({ id: 'io.example.app' })] };
```

From code:

```ts
import { makeInstaller, pack } from '@okeru/webview';

const app = await pack({ page: 'dist', outdir: 'native', id: 'io.example.app', version: '1.2.3' });
await makeInstaller({ app, outdir: 'release' });
```

## Before you give it to others

- **Sign it.** macOS and Windows warn about, or refuse, an app that was downloaded and is not signed. With a certificate of yours,
  `bunx @okeru/webview installer --sign` does it, and has Apple notarize it. `bunx @okeru/webview signing` helps you to get ready
- **Keep `NOTICES.txt`** with the app. It has the licenses of what the window is made of
- **Let it update itself**, if you like: [`update` and `startPwa()`](https://aozame-io.github.io/okeru/webview/updates) get new
  versions that you signed, and put them in

The [guide](https://aozame-io.github.io/okeru/webview/) has what a page can do in the window, what it cannot, and what each system needs.
