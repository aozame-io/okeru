# @okeru/webview

Makes a web app an app that opens in a window of its own, on macOS, Windows and Linux.

The app stays as it is. Its pages are shown by the web view that the system already has, so no browser is packed with
it, and the window itself is 1 to 3 MB. You need neither Rust nor a settings file.

**[Guide](https://github.com/aozame-io/okeru/blob/main/docs/guide/window.md)** · **[ガイド（日本語）](https://github.com/aozame-io/okeru/blob/main/docs/ja/guide/window.md)**

> This is an early version (alpha), and the names here may still change.

## Start

```sh
npm install -D @okeru/webview
npx @okeru/webview dist --id io.example.app
```

`dist` is the folder your build wrote, with `index.html` and `manifest.webmanifest` in it. The app comes into `native`,
for the system you run this on. The name, the icon and the kinds of files it opens are taken from the manifest.

For an installer (`.dmg`, `-setup.exe` or `.deb`, for the system you run this on):

```sh
npx @okeru/webview installer native
```

From code:

```ts
import { makeInstaller, pack } from '@okeru/webview';

const app = await pack({ page: 'dist', outdir: 'native', id: 'io.example.app', version: '1.2.3' });
await makeInstaller({ app, outdir: 'release' });
```

## Before you give it to others

- **It is not signed.** macOS and Windows warn about, or refuse, an app that was downloaded and is not signed. Signing it,
  and having Apple notarize it, takes a certificate of yours
- **Keep `NOTICES.txt`** with the app. It has the licenses of what the window is made of
- There are no updates by themselves

The [guide](https://github.com/aozame-io/okeru/blob/main/docs/guide/window.md) has what a page can do in the window, what it cannot, and what each system needs.
