# Links that open the app

A link such as `notes://item/3`, in a browser, a mail or a chat, can open your app at the right place. You need no option for it, only the manifest:

```json
{
  "name": "Notes",
  "protocol_handlers": [{ "protocol": "web+notes", "url": "/open?link=%s" }]
}
```

`url` is the page that opens, and `%s` becomes the whole link. Chrome and Edge read the same lines for an installed web app.

- `web+notes` works in the window and in Chrome and Edge. After `web+` come only the letters a to z
- `notes` works only in the window. A browser ignores names without `web+`
- Names that others already use, such as `http`, `mailto` and `file`, are left out with a note when you make the app

## Read the link in the page

```ts
export function itemIn(link: string | null): number | undefined {
  const [, item] = /^web\+notes:\/\/item\/(\d{1,9})$/.exec(link ?? '') ?? [];
  return item === undefined ? undefined : Number(item);
}

const item = itemIn(new URLSearchParams(location.search).get('link'));
if (item !== undefined) document.title = `Note ${String(item)}`;
```

**Any website can send such a link.** Take only what you expect, as above. Let a link show something, and ask the person before it deletes, sends or buys anything.

## Stay in one window

Each link opens another window, and so does each file. If your app should stay in one window, say so in the manifest:

```json
{
  "name": "Notes",
  "launch_handler": { "client_mode": "focus-existing" }
}
```

The window that was used last then comes to the front. Its page is not loaded again, and hears of the link or the files through `launchQueue`:

```ts
type Launch = { targetURL?: string; files: readonly FileSystemFileHandle[] };
// TypeScript does not know it yet
declare const launchQueue: { setConsumer(consumer: (launch: Launch) => void): void } | undefined;

if (typeof launchQueue !== 'undefined') {
  launchQueue.setConsumer(({ targetURL, files }) => {
    if (targetURL !== undefined) console.log(new URL(targetURL).searchParams.get('link'));
    files.forEach((file) => console.log(file.name));
  });
}
```

There can be only one consumer. `onReceived()` of `@okeru/pwa` is one too, and gives you only the files, so use one or the other. `navigate-existing` does not work in the window: what is opened gets a window of its own.

## Try it

The system knows the links once the app is [installed](installer.md). Before that, start the program with a link yourself:

```sh
bunx @okeru/webview dist --id io.example.app
native/notes --link "web+notes://item/3"
```

On macOS, the system hands over the links, so this does not work there. Open the app once, and then the link:

```sh
open native/Notes.app
open "web+notes://item/3"
```

Removing the app on Windows and Linux removes its links too. On Windows, links that another app has taken over since stay with that app. When two apps want the same links, the system or the person decides which one opens.
