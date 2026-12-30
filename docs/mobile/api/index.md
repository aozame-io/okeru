# Settings and commands

What you say about your app can be in `okeru.config.ts`, beside its `package.json`. Then `bunx @okeru/mobile` needs nothing more. What the command is told goes before what the file says.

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

The parts for [`@okeru/pwa`](../../pwa/api/config.md) and [`@okeru/webview`](../../webview/api/config.md) can be in the same file. It can also be [in TOML](../../pwa/api/config.md#in-toml), as `[mobile]` in `okeru.config.toml`.

## `mobile`

| Option    | On the command line | Left out                                                                  | What it is                                                                                                                                                                                                                         |
| --------- | ------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page`    | the folder          | found by itself                                                           | the folder with the built web app                                                                                                                                                                                                  |
| `id`      | `--id`              |                                                                           | what the app is called among all apps. It can never be changed once the app is in a store. For Android, a `-` in it becomes a `_`                                                                                                  |
| `devices` | `--for`             | all of them                                                               | `['iphone', 'ipad', 'android']`                                                                                                                                                                                                    |
| `allow`   | `--allow`           | `{}`                                                                      | `camera`, `location` and `microphone`, with the text that iPhones show, or `true` on Android. It can be [in many languages](../stores.md#in-many-languages). The page gets nothing else. On the command line: `--allow "camera=…"` |
| `icon`    | `--icon`            | the one in the manifest, or else `public/icon.svg`, `icon.png` or another | the path of an SVG, or of a square picture of 1024x1024, which the App Store wants                                                                                                                                                 |
| `version` | `--app-version`     | the version in `package.json`                                             | the version that people see                                                                                                                                                                                                        |
| `build`   | `--build`           | made of the version                                                       | a number that has to go up with each upload to a store. `1.2.3` is 1002003                                                                                                                                                         |
| `team`    | `--team`            | choose it in Xcode                                                        | your team at Apple, such as `A1B2C3D4E5`                                                                                                                                                                                           |
| `outdir`  | `--out`             | `mobile`                                                                  | the folder to write the projects into                                                                                                                                                                                              |

`--for` and `--allow` can be said more than once.

## `run`

```sh
bunx @okeru/mobile run iphone --on "iPhone 17"
```

Builds the projects that were made, and opens the app. Name `iphone`, `ipad` or `android`. `--on` chooses the simulator by its name, [your own iPhone or iPad](../developing.md#on-your-own-iphone-or-ipad) by the name in its settings, or the Android phone as `adb devices` calls it. Without it, a simulator or an Android phone that is there is taken.

## `dev`

```sh
bunx @okeru/mobile dev android
```

Runs the Vite of the folder and shows its page in the app, on what `run` would open. It takes `--on` as well, and `--id`, `--allow`, `--icon`, `--team` and `--app-version` as above: [Development](../developing.md).

## From code

`pack()` writes the projects, and `open()` does what `run` does. Both work in Bun and in Node:

```ts
import { open, pack } from '@okeru/mobile';

await pack({ page: 'dist', outdir: 'mobile', id: 'io.example.app' });
await open({ app: 'mobile', device: 'iphone' });
```

`pack()` takes the options above, and needs `page`, `outdir` and `id`. It does not read `okeru.config.ts`, and takes no version from `package.json`: say `version`, too.

## In the page

`@okeru/mobile/page` has what only the app can do:

- `appSystem()` gives `'ios'` or `'android'` in the app, and `undefined` in a browser. See [Whether the page is in the app](../in-the-app.md#whether-the-page-is-in-the-app)
- `signInAt(address, back)` opens the page of a service at `address` in the browser of the device, and gives the link beginning with `back` that it ended with, or `undefined` when the person closed it. See [Signing in](../signing-in.md)
