# okeru.config.ts

What you say about your app can be in a file, in the folder of the app, beside its `package.json`. The commands then need nothing more. You do not need the file: all of it can be said on the [command line](cli.md) too.

<SettingsFilm />

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    id: 'io.example.app',
    allow: { camera: 'To show you to the others', notifications: true },
    installer: { maker: 'Example <hello@example.com>', choices: true },
  },
});
```

```json
{
  "scripts": {
    "app": "vite build && okeru-webview",
    "installer": "okeru-webview installer"
  }
}
```

Beside `webview` there is `wasm`, the folders of [what you have written in Rust for the page](../../pwa/rust.md): `wasm: ['search']`. In TOML, write it above the first `[…]`.

## `webview`

| Option         | Left out                                                            | What it is                                                                                                                                                                                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page`         | the folder that the build wrote, such as `dist`                     | the folder with the built web app                                                                                                                                                                                                                                                                                                 |
| `outdir`       | `native`                                                            | the folder to write the app into                                                                                                                                                                                                                                                                                                  |
| `id`           | what `--id` says                                                    | what the app is called among all apps. Do not change it later                                                                                                                                                                                                                                                                     |
| `icon`         | the icon in the manifest, or else `icon.svg` or another in `public` | the picture that [the icon](../install.md#what-the-build-has-to-have) is made of: [any kind](../../pwa/name-and-icon.md#the-icon) that `@okeru/pwa` takes                                                                                                                                                                         |
| `manifest`     | the one in the folder                                               | the [web app manifest](../install.md#what-the-build-has-to-have), such as `{ name: 'Notes' }`. It takes the place of the one in the folder                                                                                                                                                                                        |
| `root`         | the folder of the file                                              | the folder of the app, where its `package.json` is                                                                                                                                                                                                                                                                                |
| `version`      | the version in `package.json`                                       | the version that the systems show                                                                                                                                                                                                                                                                                                 |
| `allow`        | `{}`                                                                | [what the app uses](../permissions.md), with the text that macOS shows                                                                                                                                                                                                                                                            |
| `files`        |                                                                     | For `files` in `allow`: the folders that [the app uses without asking](../disk.md#what-the-app-can-reach), as `{ read, write }`                                                                                                                                                                                                   |
| `connect`      | `[]`                                                                | [where the page may connect to](../connect.md), such as `https://api.example.com`                                                                                                                                                                                                                                                 |
| `sites`        | `[]`                                                                | sites of others that open [in a window of the app](../connect.md#other-sites-in-a-window-of-the-app), such as `https://help.example.com`                                                                                                                                                                                          |
| `fileMenu`     | `[]`                                                                | [entries in the menu of a file](../files.md#in-the-menu-of-a-file): `name`, `url` and `files`                                                                                                                                                                                                                                     |
| `services`     | `[]`                                                                | the kinds of [devices on the network](../devices.md) that the app looks for. It takes `network` in `allow`, too                                                                                                                                                                                                                   |
| `command`      | none                                                                | [what opens the app in a terminal](../command.md), such as `notes`                                                                                                                                                                                                                                                                |
| `helper`       |                                                                     | the folder of your [functions in Rust](../rust.md), or the path of another [program of your own](../helper.md), already built                                                                                                                                                                                                     |
| `clickThrough` | `false`                                                             | on macOS, [a click into a window behind another one](../tabs.md#windows-behind-another-one-on-macos) is for the page, too                                                                                                                                                                                                         |
| `errorLog`     | `false`                                                             | writes errors and crashes of the app into a [log](../error-log.md) on the person's computer                                                                                                                                                                                                                                       |
| `texts`        |                                                                     | [what the installer for Windows says](../languages.md#what-the-installer-says), in other words or more languages, as `{ installer: { … } }`                                                                                                                                                                                       |
| `update`       |                                                                     | `{ from, publicKey }`: where [newer versions](../updates.md) are, and the key that they are signed with                                                                                                                                                                                                                           |
| `mayRun`       | none                                                                | the only commands that the page may run without `any-command`, such as `[['ffprobe', '<file>']]` ([only some commands](../commands.md#only-some-commands))                                                                                                                                                                        |
| `installer`    |                                                                     | for `okeru-webview installer`: `outdir` (`release`), `maker`, `choices`, `license`, `welcome`, `picture` and [`sign`](../signing.md#where-there-are-several-certificates), as in [`makeInstaller()`](pack.md#makeinstalleroptions); and `store`, [what the Microsoft Store calls the app](../store.md), which only `--store` uses |

`icon`, `manifest` and `root` mean the same as in `pwa`, the part of the same file for [`@okeru/pwa`](../../pwa/api/config.md). An app that uses both packages says them only there: the build of `@okeru/pwa` puts the manifest and the icons into the folder. The editor knows both parts, whichever of the two packages you installed.

## In TOML

The same can be in `okeru.config.toml` instead. The options and what is checked are the same:

```toml
#:schema ./node_modules/@okeru/webview/dist/config.schema.json

[webview]
page = "dist"
id = "io.example.app"

[webview.allow]
camera = "To show you to the others"
notifications = true

[webview.installer]
maker = "Example <hello@example.com>"
choices = true
```

The first line lets the editor offer the options, explain them and mark mistakes while you write. See [what it takes](../../pwa/api/config.md#in-toml).

## With Vite

The plugin makes the app at the end of every `vite build`:

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';
import { webview } from '@okeru/webview/vite';

export default { plugins: [okeru(), webview({ id: 'io.example.app' })] };
```

`webview()` takes the options in the table, all but `installer`, and reads the file too. Put it after `okeru()`, if you use that. The installer is a command of its own.

To make the app only when you ask for it, with `vite build --mode app`:

```ts
// vite.config.ts
import { webview } from '@okeru/webview/vite';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  plugins: [mode === 'app' && webview({ id: 'io.example.app' })],
}));
```

The build stops if `base` of Vite is anything but `/` or `./`. If you publish the app under a path, use the plugin only in `vite build --mode app`, as above, with `/` as `base`.

The plugin is for apps that Vite builds alone. With SvelteKit, Astro and others, run `okeru-webview` after the build.

## Where the file is looked for

The commands look in the folder that they run in, and the plugin in the folder of `vite.config.ts`. No other folder is looked at. In a monorepo, put a file into the folder of each app, and run the command there. `pack()` and `makeInstaller()` do not read it.

What is said to the command or to the plugin replaces the option of the same name in the file. With `--allow` on the command line, nothing of `allow` in the file is left. The paths in the file are counted from the folder that it is in.

The file can be called `okeru.config.ts`, `.mts`, `.js`, `.mjs` or `.toml`. Only one of them may be there. Node reads the first two from 22.18 on, and Bun always. See [what the file can be called](../../pwa/api/config.md#what-the-file-can-be-called).
