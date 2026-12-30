# Say where the app may connect to

The page has only the files of the app. It connects to no other place until you write down which ones:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    connect: ['https://api.example.com', 'https://*.example.org'],
  },
});
```

Or on the command line, once for each:

```sh
bunx @okeru/webview dist --id io.example.app --connect https://api.example.com
```

It counts for all that a page loads and sends: `fetch()`, `WebSocket`, scripts, styles, fonts, pictures, video and `<iframe>`. [`appFetch()`](fetch.md) goes by the same list.

| Address                        | Where the app may connect to                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `https://api.example.com`      | this server, on the usual port                                                                                      |
| `https://api.example.com:8443` | this port of it. `:*` is for all ports                                                                              |
| `https://*.example.com`        | all names that end like this. `example.com` itself is not one of them                                               |
| `https://*`                    | all of the web, on the usual port                                                                                   |
| `http://localhost:11434`       | a program on this computer, such as a model that runs there                                                         |
| `local`                        | this computer and the network around it, on all ports, with `http` and `https`                                      |
| `http://*`                     | all servers without encryption, on the usual port. It has to stand together with `local`, for it can lead back home |
| `all`                          | everywhere, as in a browser                                                                                         |

- `https://` is for `wss://` as well, and `http://` for `ws://`
- An address has no path. All paths of the server are allowed
- Write down as little as you can. Script that somebody else got into your page can then send what it finds only to these places

## What is different for `appFetch()`

`appFetch()` is not held back by CORS, so it is more careful with this computer and the network around it:

- All that `all` or a `*` stands for stops at the door of the home or the company. `localhost`, `192.168.1.1` and names that lead there are refused, unless they are written down or `local` is. `fetch()` in the page is not held back in this way
- `all` is for `https` only. For a server without encryption, write down its address, too
- With `local`, it reaches every device on the network. The page itself then reaches only `localhost`, `127.0.0.1` and names that end in `.local`. For a device that has only a number, use `appFetch()`, or write down the number

## Pages of other sites in an `<iframe>`

A site that you have written down can be shown in an `<iframe>`, as in a browser. It gets what a web page gets, and nothing of the app: no function of okeru, no file, no window, and not what your script has in its memory.

- Pages of your own app in an `<iframe>` and the page around them can use one another, as in a browser
- Another site and your page can speak with `postMessage()`. Look at `event.origin` before you trust what comes in
- It gets the camera, the microphone or the place of the person only when you say so twice: with [`--allow`](permissions.md), and with `<iframe allow="camera">`
- What it loads by itself is up to that site, and not to `connect`
- `alert()`, `confirm()` and `prompt()` of another site are not shown on macOS and Linux, for they would look like those of your app. Windows shows them with the name of the site

Some sites do not let others show them in a frame. Open those in the browser, with a link, or in a window of the app:

## Other sites in a window of the app

A link to another site opens the browser of the person. A site that you write into `sites` opens in a window of the app instead, such as your help pages or your shop:

```ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    sites: ['https://help.example.com'],
  },
});
```

Or `--site https://help.example.com`. Addresses are written as above, without `local` and `all`. A link, `window.open()` and `location.href` open it, and your own page stays where it is.

- The site gets nothing of okeru, no file of the app, and none of the camera, the microphone, the place and the clipboard, whatever your app may use
- It cannot reach your page, nor your page the site. Its cookies and what else it keeps lie in a place of their own
- The title of the window begins with the name of the server, so that people see whose page it is
- What leads from there to a site that is not in the list opens the browser. For a login by way of another site, write that one down as well
- These windows close together with the last window of the app
- The page itself may still not load anything from there. That is what `connect` is for

## When something does not come

The app was made with a note such as `the page loads from https://fonts.example.com, and the app may not connect there`. It finds the addresses in your HTML and CSS. Those that only your script knows are found when it asks for them: the console and the terminal that the app was opened from then say which address to add.

## What this does not hold back

- A link to another site, `window.open()` and `location.href` open the browser of the person, or a window for a site in `sites`, with whatever stands in the address
- [Commands](commands.md) and your own [helper](helper.md) connect to where they want. okeru cannot hold back other programs
- [Updates](updates.md) come from the address in `update`, which does not have to stand in `connect`
- WebRTC (`RTCPeerConnection`) speaks to other computers without asking for an address, so it is only there with `all`

- `<link rel="preconnect">` and `dns-prefetch` still look up the server that they name, and may open a connection to it, but load nothing

While you make the app, `okeru-webview dev` lets the page reach the servers on your computer, so that Vite can tell it what has changed.

## Coming from 0.1.0

Until 0.1.0, the page could connect to everywhere. If your app speaks to a server or loads something from another site, add those to `connect`. `connect: ['all']` leaves it as it was.
