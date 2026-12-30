# Introduction

`@okeru/mobile` makes a built web app an app for iPhone, iPad and Android. It writes two small projects, one that Xcode opens and one that Android Studio opens, with the whole web app in them. The pages are shown by the web view that the phone already has.

If your app is fine in a browser, you do not need this: [`@okeru/pwa`](../pwa/index.md) lets people install it from there, on phones too, and updates reach them by themselves. Take `@okeru/mobile` when the app has to be in the App Store or on Google Play. For computers, there is [`@okeru/webview`](../webview/index.md).

> [!WARNING]
> This package is new, and has not been tried on a real phone. See [what has been tried](#what-has-been-tried) before you build on it.

## What you need

- Bun, or Node 22.12 or later
- A build that writes a folder with an `index.html`, made to be served at `/` (`base: '/'` in Vite)
- A picture for the icon in `public` (`static` in SvelteKit): `icon.svg`, or a square `icon.png` of 1024x1024, which the App Store wants. Another place can be said in the [settings](api/index.md)
- For iPhone and iPad, a Mac with [Xcode](https://developer.apple.com/xcode/)
- For Android, [Android Studio](https://developer.android.com/studio) on any computer

The app is made for iOS and iPadOS 16 or later, and for Android 8 or later.

## Make the projects

```sh
bun add -d @okeru/mobile@alpha
bun run build
bunx @okeru/mobile --id io.example.app
```

The folder of your build is found by itself, such as `dist`, `build` or `out`. To name another one, write it first: `bunx @okeru/mobile www --id io.example.app`. The name is the `<title>` of the page. If there is a `manifest.webmanifest` in the folder, the name, the colour and the icon are taken from it. `--id` is what the app is called among all apps, and can never be changed once the app is in a store.

The projects come into `mobile`:

| Folder                     | For             | Open it with   |
| -------------------------- | --------------- | -------------- |
| `mobile/ios/App.xcodeproj` | iPhone and iPad | Xcode          |
| `mobile/android`           | Android         | Android Studio |

`mobile` is written anew each time. Do not change what is in it, and leave it out of git.

## Open the app

```sh
bunx @okeru/mobile run iphone
bunx @okeru/mobile run ipad
bunx @okeru/mobile run android
```

This builds the project and opens the app. `iphone` and `ipad` open a simulator. `android` needs an emulator that is running, or a phone that is connected with USB debugging.

After a change in your web app, build it, make the projects anew, and run it again. [Your first app](first-app.md) goes through all of it once, and [Development](developing.md) shows how to look into the page.

## What has been tried

A small app is made and opened on a simulator of an iPhone 17 and of an iPad (A16), both with iOS 26.5, and on an emulator with Android 16. These things are done with it there:

- It reads its own files, stores data, and has them again after it was opened anew
- It keeps the screen on, and is asked whether the colours are dark
- A page of another site, shown inside the page, cannot use what the app gives to its own page
- [`dev`](developing.md) shows the page of Vite in it, and what is saved is there at once. The way to an iPhone or iPad of your own is tried with a simulator in its place, so without the signing of Apple
- [`signInAt()`](signing-in.md) opens a page over the app, and the link at its end leads back. The service is a small server of the test
- The app is built as for a store. It is not signed for one
- On Android, a file is saved, `confirm()` is answered, the camera is allowed, the back button goes back, and a link to another site opens the browser

**Not tried yet:** real phones and tablets, older systems, handing an app in to a store, the sheet of `navigator.share()`, `navigator.geolocation`, choosing files with `<input type="file">`, and `run android` on Windows.
