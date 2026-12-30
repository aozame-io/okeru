# Notifications

`notify()` shows a notification of the system. It is the same function as in a browser, so one page does for both.

```ts
import { notify } from '@okeru/webview/page';

await notify({
  title: 'Your video is ready',
  body: 'It took 3 minutes',
  image: '/preview.png',
  open: '/videos',
  buttons: [{ title: 'Show the log', open: '/log' }],
});
```

The app has to say that it uses them:

```sh
bunx @okeru/webview dist --id io.example.app --allow notifications
```

A press opens the page in `open`: in the window that shows it already, or else in another one. An app with [`"client_mode": "focus-existing"`](links.md) opens no other window, and gets the address through `launchQueue`.

`notify()` says `'on'` when the notification is shown, and `'refused'` when the person has turned the notifications of the app off. macOS asks the person on the first one. A button of your settings can then [open those of the system](permissions.md#open-the-settings-of-the-system).

## What it can say

Only `title` is needed.

| Field     | What it is                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `title`   | the title                                                                                                                             |
| `body`    | the text                                                                                                                              |
| `open`    | the page of the app that a press opens. Without it, a press brings the app to the front                                               |
| `icon`    | a small picture beside the text                                                                                                       |
| `image`   | a large picture. macOS and Linux show one picture only: `image`, or else `icon`                                                       |
| `badge`   | the number [on the icon of the app](window-and-icon.md#a-number-and-a-bar-on-the-icon). `0` takes it away. This needs `--allow badge` |
| `tag`     | takes the place of the one before with the same `tag`                                                                                 |
| `silent`  | makes no sound                                                                                                                        |
| `buttons` | up to two, each `{ title, open }`. macOS shows them when the mouse is on the notification, and some desktops of Linux leave them out  |
| `at`      | [a time](#at-a-time), as a `Date`                                                                                                     |

A picture can be of any kind that the page can show. One from another site has to [let the page read it](https://developer.mozilla.org/docs/Web/HTML/How_to/CORS_enabled_image). Without the picture, the text is shown all the same.

## At a time

```ts
import { closeNotice, notify } from '@okeru/webview/page';

const at = new Date(Date.now() + 25 * 60 * 1000);
await notify({ title: 'Take a break', tag: 'break', at });

// It is not needed any more
await closeNotice('break');
```

`closeNotice()` calls off the one with this `tag`, and also takes away one that is there already. In a browser, `notify()` with a time that is still to come shows nothing and says `'unsupported'`: no browser can do that.

## While the app is closed

| The app is not running             | macOS                       | Windows                     | Linux        |
| ---------------------------------- | --------------------------- | --------------------------- | ------------ |
| One with `at` comes at its time    | yes                         | yes                         | no           |
| A press on one that is still there | opens the app with its page | opens the app with its page | does nothing |

On Linux the app has to run until then. It can [go on in the tray](closing.md) after its window is closed.

## From a server

Web Push does not reach a window: there is no service worker, and Apple [leaves it out of web views](https://developer.apple.com/forums/thread/760767). `startPush()` says `'unsupported'`. Let the app go on in the tray, listen to your server, for example with an `EventSource`, and call `notify()`. It gets nothing while it is not running.

## `Notification` of the web

It works too, with `title`, `body`, `tag` and `silent`. The page gets the click itself, so it has to be open still.
