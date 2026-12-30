# What works in the app

The page uses what it uses in a browser, under the same names. The app adds what the web views of the phones lack.

| The page uses                                     | In the app                                                                  |
| ------------------------------------------------- | --------------------------------------------------------------------------- |
| a link with `download`                            | asks where to save the file                                                 |
| `<input type="file">`                             | lets the person choose files or pictures                                    |
| `navigator.share()`                               | shows the sheet of the system. On Android only text and addresses, no files |
| `navigator.wakeLock`                              | keeps the screen on                                                         |
| `getUserMedia()`, `navigator.geolocation`         | asks the person, when [`allow`](api/index.md) has it                        |
| `env(safe-area-inset-*)` and `viewport-fit=cover` | on iPhone, as in Safari. On Android the page never lies under the bars      |
| a link to another site, `mailto:` and `tel:`      | opens it in the app for it                                                  |
| the back button of Android                        | goes back, and out of the app from the first page                           |

If the page lets people take pictures with `<input type="file">`, say `camera` in `allow` too. Some of this has [not been tried yet](introduction.md#what-has-been-tried).

## Where the page comes from

The page comes from `app://localhost` on iPhone and iPad, and from `https://app.localhost` on Android. If it speaks to your server, the server has to allow both origins (CORS): [Connect to your server](server.md).

All of the web app is in the app, so there is no service worker, and none is needed. A new version reaches people through the store.

## Whether the page is in the app

`appSystem()` is `'ios'` on iPhone and iPad, `'android'` on Android, and `undefined` in a browser:

```ts
import { appSystem } from '@okeru/mobile/page';

if (appSystem() === undefined) console.log('This is a browser');
```

## What does not work

- Notifications
- Purchases in the app
- Swift, Kotlin or Java of your own beside the page

If you need one of these, take [Capacitor](https://capacitorjs.com).
