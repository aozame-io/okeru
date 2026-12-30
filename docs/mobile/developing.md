# Development

With Vite, you can write the page while it is in the app:

```sh
bunx @okeru/mobile dev iphone
bunx @okeru/mobile dev ipad
bunx @okeru/mobile dev android
```

This runs the Vite of the folder, builds the app once, and opens it on what [`run`](api/index.md#run) would open it on. What you save is there at once, as in the browser, and the page keeps its state where Vite can do that. Press Ctrl+C to end.

The id comes from [okeru.config.ts](api/index.md), or from `--id`. For your own Android phone, connect it by USB: it needs no network for this. On your own iPhone, `dev` does not work yet.

## What is different from the finished app

- It is an app of its own: its id ends in `.dev`. What it stores is apart from the finished app, and both can be on one phone. It stays there afterwards, but shows nothing without `dev`
- Name, icon and `allow` are read when it is built. After you change them, run the command again
- What only the server of Vite answers, such as `server.proxy`, is not in the finished app. On Android it is asked without what the page sends, so only `GET` works. [Call the full address of your server](server.md)
- A Content Security Policy in the page is loosened for what Vite needs. Look at the finished app too, before you hand it in
- `server.host`, `server.port` and `server.open` of Vite are not used, and `server.https` is an error

The finished app does not know of a server: `bunx @okeru/mobile` never writes one into the projects.

## In the browser

Without Vite, or for most of the work, the browser is enough. Run `bun run dev`, and turn on the view for phones in the developer tools. Nearly all of the app is the same there. These things are different, so look at them in the app:

- The camera, the microphone and the place, which the app has to [allow](api/index.md)
- Saving a file, sharing, and links to other sites
- Requests to your server, which come from [another origin](server.md)
- The bars at the edges of the screen, the keyboard, and the back button of Android

## The finished app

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

The app that `dev` or `run` opens lets you see its console, its network and its elements:

- **iPhone and iPad** (iOS 16.4 or later): open Safari on the Mac, and choose the simulator under **Develop**. Safari shows that menu after you turn it on in its settings, under **Advanced**
- **Android**: open `chrome://inspect` in Chrome on the computer, and choose **Inspect** below the app

An app that is built for a store has none of this.

## On your own phone

- **iPhone**: open `mobile/ios/App.xcodeproj` in Xcode, choose your team and your phone, and press Run. `run iphone` and `dev iphone` open only simulators
- **Android**: turn on USB debugging on the phone, connect it, and use `run android` or `dev android`. With more than one phone, choose it with `--on`, by the name that `adb devices` shows

okeru itself has [not been tried on a real phone yet](introduction.md#what-has-been-tried).
