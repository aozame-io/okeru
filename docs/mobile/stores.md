# Put it into the stores

`@okeru/mobile` makes the projects. Signing the app and handing it in is done in Xcode and Android Studio. This has [not been tried yet](introduction.md#what-has-been-tried) with an app made by this package.

## Before you begin

- For the App Store, you need a membership of the [Apple Developer Program](https://developer.apple.com/programs/)
- For Google Play, you need an account of the [Play Console](https://play.google.com/console/)
- To only try the app on your own iPhone, an Apple Account is enough: choose your Personal Team in Xcode. Such an app [stops after 7 days](https://developer.apple.com/support/compare-memberships/)

Apple refuses apps that are no more than [a website in a wrapper](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality). The app should be useful without a network, and feel like an app.

## In many languages

Put the names into the manifest, and the reasons into the settings:

```json
{ "lang": "en", "name": "Notes", "name_localized": { "ja": "メモ" } }
```

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/mobile/config';

export default defineConfig({
  mobile: {
    id: 'io.example.app',
    allow: { camera: { en: 'To take photos for your notes', ja: 'メモに付ける写真を撮るため' } },
  },
});
```

Phones show those of their own language, and English to all others. Where the app has no name in English, it is `name` of the manifest. `short_name_localized` is for the name under the icon. What the stores show, such as the description, is written in the stores.

## App Store

1. Say your team as `team` in the [settings](api/index.md), so that you need not choose it in Xcode each time
2. Open `mobile/ios/App.xcodeproj` in Xcode
3. Choose Any iOS Device, then Product > Archive
4. Choose Distribute App

## Google Play

1. Open `mobile/android` in Android Studio
2. Choose Build > Generate Signed App Bundle
3. Make a key there, and keep it outside of `mobile`, which is written anew each time. You need it again for each new version
4. Upload the file in the Play Console

## A new version

Both stores want a higher number for each upload. It is made of the version in your `package.json`, so raise that one, build, and make the projects anew. To upload the same version once more, say a higher `build`.
