# Notifications

Your server sends a message, and the device shows it, also while the app is closed. okeru has all the parts: the key, the
button, and the sending.

> [!NOTE]
> TRIED

## Try it with Vite

There is nothing to set up. Put a button into the page and open the development server:

```ts
import { startPush } from '@okeru/pwa';

document.querySelector('#notify')!.addEventListener('click', () => void startPush());
```

Press the button, allow the notifications, and send one from another terminal:

```sh
bunx okeru push "Hello" --open /inbox
```

The [plugin of Vite](frameworks/react.md) stands in for your server here, with a key of its own. As soon as your own
server answers at `/okeru-push`, such as through `server.proxy`, that one is asked instead. Other development servers have
no service worker, so build the app and look at the result there.

## 1. Make the key, once

```sh
bunx okeru push-key
```

This writes `OKERU_PUSH_KEY` into `.env.local`, or into the `.dev.vars` or `.env` you have, and sees to it that Git leaves
that file alone. Give the same line to your server as a secret. A new key ends all sign-ups, so keep it.

## 2. A button in the page

```ts
import { renewPush, startPush, stopPush } from '@okeru/pwa';

const button = document.querySelector<HTMLButtonElement>('#notify')!;

/** Call it when the app opens and someone is signed in. It never asks the person. */
export async function showButton(): Promise<void> {
  const state = await renewPush();
  button.hidden = state !== 'off' && state !== 'on';
  button.textContent = state === 'on' ? 'Turn notifications off' : 'Tell me about news';
}

button.addEventListener('click', async () => {
  if ((await renewPush()) === 'on') await stopPush();
  else await startPush();
  await showButton();
});
```

`startPush()` asks the person and signs the device up at your server. `renewPush()` tells the server the address of today,
since browsers change it now and then. Both say how it stands:

| State           | What it means                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| `'on'`          | notifications are on                                                                                       |
| `'off'`         | they are not, and can be turned on                                                                         |
| `'refused'`     | the person said no. Only the settings of the browser change that                                           |
| `'install'`     | an iPhone or iPad where the app is not on the Home Screen yet. Show [how to install it](install-button.md) |
| `'unsupported'` | this browser has no notifications                                                                          |

Call `startPush()` from a press on a button. Browsers refuse or hide the question otherwise, and after a “no” the page
cannot ask again. Say first what the notifications are for.

## 3. The server

`createPush()` runs wherever `fetch()` does: Bun, Node, Deno and Cloudflare Workers. What it needs from you is a place to
keep the devices. This is all of it with hono and the database in Bun:

```ts
// push.ts
import { Database } from 'bun:sqlite';

import { createPush, type PushDevice } from '@okeru/pwa/push';

const db = new Database('app.db');
db.run('CREATE TABLE IF NOT EXISTS devices (endpoint TEXT PRIMARY KEY, person TEXT, device TEXT)');

export const push = createPush<string>({
  key: process.env['OKERU_PUSH_KEY'],
  site: 'https://app.example.com',
  save: (device, person) =>
    db.run('REPLACE INTO devices VALUES (?, ?, ?)', [
      device.endpoint,
      person,
      JSON.stringify(device),
    ]),
  remove: (endpoint) => db.run('DELETE FROM devices WHERE endpoint = ?', [endpoint]),
});

export const devicesOf = (person: string): PushDevice[] =>
  db
    .query<{ device: string }, [string]>('SELECT device FROM devices WHERE person = ?')
    .all(person)
    .map(({ device }) => JSON.parse(device));
```

One route answers the page:

```ts
import { Hono } from 'hono';

import { push } from './push';

const app = new Hono<{ Variables: { person: string } }>();
app.all('/okeru-push', (c) => push.answer(c.req.raw, c.get('person')));
```

And one call sends, from wherever something happens:

```ts
import { devicesOf, push } from './push';

await push.send(devicesOf('aoi'), {
  title: 'A message from Ren',
  body: 'Are you coming tonight?',
  open: '/inbox',
});
```

- `answer()` takes a standard `Request` and gives a `Response`, so it fits every server that has them. Its second
  argument is handed on to `save()`. **Take it from the session, and never from what the page says**
- `remove()` is called when somebody turns notifications off, and by `send()` for devices that are gone
- `send()` gives `{ sent, gone, failed }`. `failed` has the devices it did not work for this time, with the reason
- The route may have another address: `startPush({ server: '/api/push' })`
- Only the push services of Google, Mozilla, Microsoft and Apple are called. An address of any other host is refused, so
  that nobody can make your server call one inside your network

What a message can have:

| Name      | What it does                                                                              |
| --------- | ----------------------------------------------------------------------------------------- |
| `title`   | the first line. The only one that is needed                                               |
| `body`    | the text                                                                                  |
| `open`    | the page a press opens (`/`)                                                              |
| `icon`    | a picture beside the text. Safari shows the icon of the app instead                       |
| `badge`   | the number on the icon of the app. `0` takes it away                                      |
| `tag`     | a notification takes the place of the one before with the same tag. iPhones may show both |
| `silent`  | without a sound                                                                           |
| `buttons` | up to two `{ title, open }`. Not every browser shows them                                 |
| `urgent`  | wakes a phone that lies unused. For what cannot wait                                      |
| `hours`   | for how long it is worth something to a device that is off (four weeks)                   |

> [!WARNING]
> A notification is shown on the lock screen, where anyone can read it. And a device that is not signed off gets those of
> the person before: [Signing in](signing-in.md) has the way to sign out.

### Cloudflare Workers

One Worker is enough. Put the key there with `bunx wrangler secret put OKERU_PUSH_KEY`, and the devices into D1:

```ts
import { createPush } from '@okeru/pwa/push';

type Rows = { bind: (...values: unknown[]) => { run: () => Promise<unknown> } };
type Env = { OKERU_PUSH_KEY: string; DB: { prepare: (sql: string) => Rows } };

export const pushOf = ({ OKERU_PUSH_KEY, DB }: Env) =>
  createPush<string>({
    key: OKERU_PUSH_KEY,
    site: 'https://app.example.com',
    save: (device, person) =>
      DB.prepare('REPLACE INTO devices VALUES (?, ?, ?)')
        .bind(device.endpoint, person, JSON.stringify(device))
        .run(),
    remove: (endpoint) => DB.prepare('DELETE FROM devices WHERE endpoint = ?').bind(endpoint).run(),
  });
```

Each device is one request of the Worker, and [a Worker may make only so many](https://developers.cloudflare.com/workers/platform/limits/).
For many devices, send in parts, such as with Queues.

## With a server that has its own way

`startPush(key)` with a public VAPID key signs nobody up, and gives what the browser gave, for a server with `web-push` or
a service. Messages have to be in the form of
[Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/). **Any other form is not shown.**

```json
{ "web_push": 8030, "notification": { "title": "Hello", "navigate": "https://app.example.com/" } }
```

Keys you have from `web-push` work here too: `OKERU_PUSH_KEY` is the public key, a dot, and the private key.

## In a window of @okeru/webview

Web Push does not work there: the window has no service worker, and Apple
[leaves it out of web views](https://developer.apple.com/forums/thread/760767). `renewPush()` says `'unsupported'`. Let the
app [go on in the tray](../webview/closing.md), listen to your server there, and show a
[`Notification`](../webview/permissions.md). It gets nothing while it is not running.

## iPhones

Apple allows this from iOS 16.4 on, and only for an app that was added to the Home Screen. The state is `'install'` before
that.
