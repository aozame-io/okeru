# Development

There is no development mode for phones yet: a change does not appear in the open app by itself. So write the page in the browser, and open the app to look at what only a phone has.

## In the browser

Run `bun run dev`, and turn on the view for phones in the developer tools. Nearly all of the app is the same there. These things are different, so look at them in the app:

- The camera, the microphone and the place, which the app has to [allow](api/index.md)
- Saving a file, sharing, and links to other sites
- Requests to your server, which come from [another origin](server.md)
- The bars at the edges of the screen, the keyboard, and the back button of Android

## In the app

Put the commands into `package.json`, with the id in [okeru.config.ts](api/index.md):

```json
{
  "scripts": {
    "build": "vite build",
    "iphone": "bun run build && okeru-mobile && okeru-mobile run iphone",
    "android": "bun run build && okeru-mobile && okeru-mobile run android"
  }
}
```

`bun run iphone` then builds everything and opens the app anew. What the app has stored stays.

## Look into the page

The app that `run` opens lets you see its console, its network and its elements:

- **iPhone and iPad** (iOS 16.4 or later): open Safari on the Mac, and choose the simulator under **Develop**. Safari shows that menu after you turn it on in its settings, under **Advanced**
- **Android**: open `chrome://inspect` in Chrome on the computer, and choose **Inspect** below the app

An app that is built for a store has none of this.

## On your own phone

- **iPhone**: open `mobile/ios/App.xcodeproj` in Xcode, choose your team and your phone, and press Run. `run iphone` opens only simulators
- **Android**: turn on USB debugging on the phone, connect it, and use `run android`. With more than one phone, choose it with `--on`, by the name that `adb devices` shows

okeru itself has [not been tried on a real phone yet](introduction.md#what-has-been-tried).
