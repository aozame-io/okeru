# From code

```ts
import { makeInstaller, pack } from '@okeru/webview';

const app = await pack({
  page: 'dist',
  outdir: 'native',
  id: 'io.example.app',
  version: '1.2.3',
  allow: { notifications: true, camera: 'To show you to the others' },
});
const installer = await makeInstaller({ app, outdir: 'release', choices: true });
console.log(installer);
```

It runs on Bun and on Node, and makes the app for the system it runs on.

## `pack(options)`

It gives the path of what is to be opened: the program, or on macOS the `.app`.

| Option         | Left out                                                            | What it is                                                                                                                                                 |
| -------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page`         |                                                                     | the folder with the built web app                                                                                                                          |
| `outdir`       |                                                                     | the folder to write into. It is written anew each time. One with other things in it is an error                                                            |
| `id`           |                                                                     | what the app is called among all apps, such as `io.example.app`. Do not change it later                                                                    |
| `icon`         | the icon in the manifest, or else `icon.svg` or another in `public` | the picture that [the icon](../install.md#what-the-build-has-to-have) is made of: [any kind](../../pwa/name-and-icon.md#the-icon) that `@okeru/pwa` takes  |
| `manifest`     | the one in `page`                                                   | the web app manifest, such as `{ name: 'Notes' }`                                                                                                          |
| `root`         | the current folder                                                  | the folder of the app, where its `package.json` and `public` are                                                                                           |
| `version`      | `0.0.0`                                                             | the version that the systems show. Only the command line and the plugin of Vite take it from `package.json`                                                |
| `allow`        | `{}`                                                                | [what the app uses](../permissions.md). The text is what macOS shows when it asks for the camera or microphone                                             |
| `connect`      | `[]`                                                                | [where the page may connect to](../connect.md), such as `https://api.example.com`                                                                          |
| `sites`        | `[]`                                                                | sites of others that open [in a window of the app](../connect.md#other-sites-in-a-window-of-the-app), such as `https://help.example.com`                   |
| `files`        |                                                                     | For `files` in `allow`: the folders that [the app uses without asking](../disk.md#what-the-app-can-reach), as `{ read, write }`                            |
| `texts`        |                                                                     | [what the installer for Windows says](../languages.md#what-the-installer-says), in other words or more languages, as `{ installer: { … } }`                |
| `update`       |                                                                     | `{ from, publicKey }`: where [newer versions](../updates.md) are, and the key that they are signed with                                                    |
| `helper`       |                                                                     | the folder of your [functions in Rust](../rust.md), or the path of another [program of your own](../helper.md), already built                              |
| `clickThrough` | `false`                                                             | on macOS, [a click into a window behind another one](../tabs.md#windows-behind-another-one-on-macos) is for the page, too                                  |
| `errorLog`     | `false`                                                             | writes errors and crashes of the app into a [log](../error-log.md) on the person's computer                                                                |
| `command`      | none                                                                | [what opens the app in a terminal](../command.md), such as `notes`                                                                                         |
| `services`     | `[]`                                                                | the kinds of [devices on the network](../devices.md) that the app looks for. It takes `network` in `allow`, too                                            |
| `fileMenu`     | `[]`                                                                | [entries in the menu of a file](../files.md#in-the-menu-of-a-file): `name`, `url` and `files`                                                              |
| `mayRun`       | none                                                                | the only commands that the page may run without `any-command`, such as `[['ffprobe', '<file>']]` ([only some commands](../commands.md#only-some-commands)) |

A `version` begins with a digit, such as `1.2.3` or `1.2.3-beta.4`, without a `v` in front.

An option that is wrong stops it before anything is written, and the message says which one and why. What is wrong in the manifest is left out, as a browser leaves it out, and `pack()` says so.

## `makeInstaller(options)`

It gives the path of the installer.

| Option    | Left out            | What it is                                                                                                                                       |
| --------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `app`     |                     | what `pack()` gave, or the folder that it wrote                                                                                                  |
| `outdir`  |                     | the folder to write into                                                                                                                         |
| `maker`   | the name of the app | who makes the app                                                                                                                                |
| `choices` | `false`             | whoever installs the app can [choose](../installer.md#let-people-choose)                                                                         |
| `license` |                     | the path of the terms, or [one for each language](../languages.md)                                                                               |
| `welcome` |                     | the path of a text that is shown first, or one for each language                                                                                 |
| `picture` |                     | the path of a PNG ([sizes](../installer.md#make-it-yours))                                                                                       |
| `sign`    | `false`             | `true`, or [which certificate](../signing.md#where-there-are-several-certificates): signs the app and the installer. It changes the app in `app` |
| `store`   |                     | `{ name, publisher, publisherName, languages }`: makes a package for the [Microsoft Store](../store.md) instead. Only on Windows                 |
