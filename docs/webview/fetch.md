# Fetch from other servers

A page can read the answer of another site only when that site allows it (CORS). Many APIs, feeds and downloads do not. With `appFetch()` the window speaks to the server in place of the page, so nothing has to be allowed there.

```ts
import { appFetch } from '@okeru/webview/page';

const answer = await appFetch('https://api.example.com/items', {
  method: 'POST',
  headers: { authorization: 'Bearer …' },
  body: JSON.stringify({ name: 'milk' }),
});
const items: unknown = await answer.json();
```

It takes what `fetch()` takes and gives a `Response`. In a browser it is `fetch()` itself. When a server of your own is all you need, [allow the page there](faq.md#my-server-refuses-what-the-app-asks) and use `fetch()`: that needs no permission.

## Say where the app may go

The app reaches only the addresses that you write down:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    fetch: ['https://api.example.com', 'https://*.example.org'],
  },
});
```

Or on the command line, once for each:

```sh
bunx @okeru/webview dist --id io.example.app --fetch https://api.example.com
```

| Address                        | What the page can reach                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `https://api.example.com`      | this server, on the usual port                                                                                                                    |
| `https://api.example.com:8443` | this port of it. `:*` is for all ports                                                                                                            |
| `https://*.example.com`        | all names that end like this. `example.com` itself is not one of them                                                                             |
| `https://*`                    | all of the web, on the usual port                                                                                                                 |
| `http://localhost:11434`       | a program on this computer, such as a model that runs there                                                                                       |
| `local`                        | this computer and the network around it, on all ports, with `http` and `https`                                                                    |
| `http://*`                     | all of the web without encryption, on the usual port. `https` is not part of it. It has to stand together with `local`, for it can lead back home |

- An address has no path. All paths of the server are allowed
- All that a `*` stands for stops at the door of the home or the company: `localhost`, `192.168.1.1` and names that lead there are refused, unless they are written down or `local` is. A name without a `*` is trusted wherever it leads
- When a server sends the page on to another address, that one is looked at, too
- An address that is not allowed fails with a `NotAllowedError` that says which one it was

Write down as little as you can. Script that somebody else got into your page can use `appFetch()` as your page can, and a Content Security Policy does not stop it. With `https://*` it could send whatever the page can read to any server. With `local` it could also reach the router and other devices at home that ask for no password.

## Read an answer while it comes

`body` is a stream, and each piece is there as soon as the server has sent it. This is how the answer of a language model appears word by word:

```ts
import { appFetch } from '@okeru/webview/page';

export async function read(show: (text: string) => void, signal: AbortSignal) {
  const answer = await appFetch('https://api.example.com/chat', { signal });
  if (!answer.ok || answer.body === null) throw new Error(`the server said ${answer.status}`);
  const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
  let piece = await reader.read();
  while (!piece.done) {
    show(piece.value);
    piece = await reader.read();
  }
}
```

A library that takes a `fetch` of your own takes this one as well: `new Client({ fetch: appFetch })`.

While the page does not read on, the window takes no more than about 1 MB ahead, and the server waits. So a large download needs little memory. To stop midway, abort the `signal` or call `reader.cancel()`.

## Send while you make it

`body` can be a `ReadableStream`. Each piece leaves as soon as it is there, and `pull` is called again only when the server has taken what came before. This sends a large file and shows how far it is:

```ts
import { appFetch } from '@okeru/webview/page';

export async function upload(file: File, show: (part: number) => void, signal: AbortSignal) {
  const reader = file.stream().getReader();
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      controller.enqueue(value);
      sent += value.byteLength;
      show(sent / file.size);
    },
    cancel: (reason) => reader.cancel(reason),
  });
  const answer = await appFetch('https://api.example.com/files', { method: 'POST', body, signal });
  if (!answer.ok) throw new Error(`the server said ${answer.status}`);
}
```

- The pieces are `Uint8Array`. For text, add `.pipeThrough(new TextEncoderStream())`
- The answer comes when everything has been sent, so this is no way to talk back and forth. Use a WebSocket for that
- The server does not learn the length beforehand. Some want to know it, such as the storage of a cloud. Give those the `File` itself
- A stream can be read only once. When the server sends the page to another address and wants the same body there (307 and 308), it fails with a `TypeError`
- In a browser this is the usual `fetch()`, and most browsers do not send streams. When the app is also a website, give the `File` itself there
- Pieces of a few bytes take long, as each goes to the window on its own. Up to 1 MB, larger ones are faster

Without a stream of your own, a `File`, a `Blob` and a `FormData` with files in it are also sent piece by piece and need little memory. On Windows, WebView2 may keep some hundred MB of a stream or a form until it tidies up, but that does not grow with the size. A `Request` is different: its body is read to the end before anything is sent. Give a large body in the second argument, as above.

## Keys and logins

- Do not put a key of your own into the app. Whoever has the app can read it. Let the person enter theirs, or let a server of yours hold the key
- Keep the key of the person with [`setSecret()`](secrets.md), not in `localStorage`
- Cookies are not kept, and those of the window are not sent. `set-cookie` can be read in `headers`, and a `cookie` header is sent when you write one
- The name and the password that the person has on the computer or at work are never sent to a server

## What is different from `fetch()`

- The server gets no `Origin`, unless you write that header
- Nothing is cached, and `cache`, `credentials`, `mode`, `integrity` and `keepalive` do nothing
- Without `AbortSignal.timeout()` there is no time limit for the answer
- The system writes headers such as `host`, `content-length` and `accept-encoding` itself, and leaves out yours. Headers take only ASCII
- When the answer sends the page to another origin, `authorization` and `cookie` are left behind, as in a browser. A header of your own such as `x-api-key` goes along
- Certificates that the system does not trust are refused, and there is no way around that. A certificate that the person or the company has added to the system works
- The proxy of the system is used
- On macOS, `statusText` is empty, and several `set-cookie` headers arrive as one. When the server does not say what kind of answer it is, or says `text/plain`, macOS may hold the first small piece back until more has come
- At most 1000 requests run at once in one window, and more fail with a `TypeError`. On Linux there are at most 32 connections to one server

## WebSocket

CORS is not about `new WebSocket()`, so the page can use it with other servers as it is. The server gets `Origin: app://localhost` (`http://app.localhost` on Windows). When it refuses that, or wants a header of its own, let a server of yours pass it on.
