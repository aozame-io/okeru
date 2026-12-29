# @okeru/mobile

Makes a web app an app for iPhone, iPad and Android.

The app stays as it is. It is put into the app whole, so it opens without a network, and its pages are shown by the web view
that the phone already has. What you get are two small projects, one that Xcode opens and one that Android Studio opens. You
write no Swift and no Java.

## Start

```sh
bun add -d @okeru/mobile
bunx @okeru/mobile dist --id io.example.app
```

`dist` is the folder your build wrote, with `index.html` and `manifest.webmanifest` in it. The name, the colour and the icon
are taken from the manifest. The projects come into `mobile`:

| Folder                     | For             | Open it with                                           |
| -------------------------- | --------------- | ------------------------------------------------------ |
| `mobile/ios/App.xcodeproj` | iPhone and iPad | [Xcode](https://developer.apple.com/xcode/)            |
| `mobile/android`           | Android         | [Android Studio](https://developer.android.com/studio) |

Or build and open the app at once:

```sh
bunx @okeru/mobile run iphone
bunx @okeru/mobile run ipad
bunx @okeru/mobile run android
```

`iphone` and `ipad` open a simulator, and need a Mac with Xcode. `android` needs Android Studio on any computer, and an emulator
that is running or a phone that is connected.

`mobile` is written anew each time, so do not change what is in it, and leave it out of git. Build the web app for `/`
(`base: '/'` in Vite).

## Say it once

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

| Option    | Left out                        | What it is                                                                                         |
| --------- | ------------------------------- | -------------------------------------------------------------------------------------------------- |
| `page`    | what the command names          | the folder with the built web app                                                                  |
| `id`      | what `--id` says                | what the app is called among all apps. It can never be changed once the app is in a store          |
| `devices` | all of them                     | `['iphone', 'ipad', 'android']`                                                                    |
| `allow`   | `{}`                            | `camera`, `location` and `microphone`, with the text that iPhones show. The page gets nothing else |
| `icon`    | the largest one in the manifest | the path of a square PNG of 1024x1024, which the App Store wants                                   |
| `version` | the version in `package.json`   | the version that people see                                                                        |
| `build`   | made of the version             | a number that has to go up with each upload to a store                                             |
| `team`    | choose it in Xcode              | your team at Apple, such as `A1B2C3D4E5`                                                           |
| `outdir`  | `mobile`                        | the folder to write the projects into                                                              |

## What the app adds to the page

| The page uses                                     | In the app                                                                  |
| ------------------------------------------------- | --------------------------------------------------------------------------- |
| a link with `download`                            | asks where to save the file                                                 |
| `<input type="file">`                             | lets the person choose files or pictures                                    |
| `navigator.share()`                               | shows the sheet of the system. On Android only text and addresses, no files |
| `navigator.wakeLock`                              | keeps the screen on                                                         |
| `getUserMedia()`, `navigator.geolocation`         | asks the person, when `allow` has it                                        |
| `env(safe-area-inset-*)` and `viewport-fit=cover` | on iPhone, as in Safari. On Android the page never lies under the bars      |
| a link to another site, `mailto:` and `tel:`      | opens it in the app for it                                                  |
| the back button of Android                        | goes back, and out of the app from the first page                           |

If the page allows itself to take pictures with `<input type="file">`, say `camera` in `allow` too.

The page comes from `app://localhost` on iPhone and iPad, and from `https://app.localhost` on Android. Your server has to allow
both origins (CORS). `appSystem()` of `@okeru/mobile/page` tells which of them the page is in, and is `undefined` in a browser.

There are no notifications yet, no purchases in the app, and no code of your own beside the page. If you need more than a page, take
[Capacitor](https://capacitorjs.com).

## Put it into the stores

You need a membership of the [Apple Developer Program](https://developer.apple.com/programs/) for the App Store, and an account of
[Google Play](https://play.google.com/console/). To only try the app on your own iPhone, an Apple Account is enough: choose your
Personal Team in Xcode. Such an app [stops after 7 days](https://developer.apple.com/support/compare-memberships/).

- **App Store**: open the project in Xcode, choose Any iOS Device, then Product > Archive, and Distribute App
- **Google Play**: open the project in Android Studio, then Build > Generate Signed App Bundle. Keep the key that you make there

Apple refuses apps that are no more than
[a website in a wrapper](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality). The app should be useful
without a network, and feel like an app.
