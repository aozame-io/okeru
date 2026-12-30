# @okeru/mobile

Makes a web app an app for iPhone, iPad and Android.

The app stays as it is. It is put into the app whole, so it opens without a network, and its pages are shown by the web view
that the phone already has. What you get are two small projects, one that Xcode opens and one that Android Studio opens. You
write no Swift and no Java.

**[Guide](https://aozame-io.github.io/okeru/mobile/)** · **[ガイド（日本語）](https://aozame-io.github.io/okeru/ja/mobile/)**

## Start

```sh
bun add -d @okeru/mobile@alpha
bunx @okeru/mobile --id io.example.app
```

The app of the folder your build wrote, such as `dist`, is taken. The name is the `<title>` of the page, and the icon is
made of `public/icon.svg` or `icon.png`. A web app manifest can say more. The projects come into `mobile`. Build and open the app:

```sh
bunx @okeru/mobile run iphone
bunx @okeru/mobile run ipad
bunx @okeru/mobile run android
```

`iphone` and `ipad` open a simulator, and need a Mac with Xcode. `android` needs Android Studio on any computer, and an emulator
that is running or a phone that is connected.

While you write the page, `bunx @okeru/mobile dev iphone` shows it in the app, and what you save is there at once (with Vite).

All of it can be in `okeru.config.ts`, and then `bunx @okeru/mobile` needs nothing more:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/mobile/config';

export default defineConfig({
  mobile: {
    page: 'dist',
    id: 'io.example.app',
    allow: { camera: 'To show you to the others' },
  },
});
```

The guide has [all settings](https://aozame-io.github.io/okeru/mobile/api/),
[what works in the app](https://aozame-io.github.io/okeru/mobile/in-the-app) and
[how it gets into the stores](https://aozame-io.github.io/okeru/mobile/stores).

There are no notifications yet, no purchases in the app, and no code of your own beside the page. If you need more than a page, take
[Capacitor](https://capacitorjs.com).

## What has been tried

A small app was made and opened on simulators of an iPhone 17 and an iPad (A16) with iOS 26.5, and on an emulator with Android 16.

**Not tried yet:** real phones and tablets, older systems, handing an app in to a store, the sheet of `navigator.share()`,
`navigator.geolocation`, choosing files with `<input type="file">`, and `run android` on Windows.
