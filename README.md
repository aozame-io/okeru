# okeru

<img src="docs/images/icon.svg" alt="" width="72" height="72">

okeru (置ける, "can be placed") puts a web app on people's devices, whatever it is built with.

| Package                                      | What it does                                                                                        |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [@okeru/pwa](packages/pwa/README.md)         | makes a web app installable from the browser and usable offline                                     |
| [@okeru/webview](packages/webview/README.md) | makes a built web app an app that opens in a window of its own, on macOS, Windows and Linux         |
| [@okeru/mobile](packages/mobile/README.md)   | makes a built web app an app for iPhone, iPad and Android, as projects for Xcode and Android Studio |

## Which one

|                                      | [`@okeru/pwa`](packages/pwa/README.md)  | [`@okeru/webview`](packages/webview/README.md)       | [`@okeru/mobile`](packages/mobile/README.md)          |
| ------------------------------------ | --------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------- |
| How people get the app               | they open your site, and can install it | they download a file: `.dmg`, `-setup.exe` or `.deb` | from the App Store or Google Play                     |
| Where it runs                        | any browser, on computers and phones    | macOS, Windows and Linux                             | iPhone, iPad and Android                              |
| New versions                         | arrive by themselves                    | arrive by themselves, once you set up updates        | come through the store                                |
| Works without a network              | yes                                     | yes                                                  | yes                                                   |
| Pages drawn by a server              | yes                                     | no                                                   | no                                                    |
| Menus, tray, files by path, commands | no                                      | yes                                                  | no                                                    |
| What you need to publish             | hosting with HTTPS                      | a certificate, or people see a warning               | accounts at the stores, and a Mac for iPhone and iPad |

One build can be used for all three.

## Start

With Vite, add the package and a picture for the icon, `public/icon.svg`:

```sh
bun add -d @okeru/pwa@alpha
```

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

After the next build, the app can be installed and opens without a network. [Your first app](https://aozame-io.github.io/okeru/pwa/first-app) goes through it step by step, and there are pages for [other frameworks](https://aozame-io.github.io/okeru/pwa/frameworks/).

Guides: **[@okeru/pwa](https://aozame-io.github.io/okeru/pwa/)** · **[@okeru/webview](https://aozame-io.github.io/okeru/webview/)** · **[@okeru/mobile](https://aozame-io.github.io/okeru/mobile/)**\
ガイド（日本語）: **[@okeru/pwa](https://aozame-io.github.io/okeru/ja/pwa/)** · **[@okeru/webview](https://aozame-io.github.io/okeru/ja/webview/)** · **[@okeru/mobile](https://aozame-io.github.io/okeru/ja/mobile/)**\
**[Sample apps](https://aozame-io.github.io/okeru/demo/)** to open on a phone

> `@okeru/pwa` was called `@okeru/okeru` up to 0.1.0-alpha.2.

## Take part

Bug reports and ideas are welcome as [issues](https://github.com/aozame-io/okeru/issues), in English or Japanese. [CONTRIBUTING.md](CONTRIBUTING.md) tells how to run the project on your computer.
