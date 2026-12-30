# Notifications

A notification can come from the page, while the app is open, or from your server, also while the app is closed. Both have
the same title, text, pictures and buttons.

> [!NOTE]
> Tried with the real push services of Google, Microsoft and Mozilla: signing up and sending, in Chrome, Edge and Firefox on
> Linux. In Chrome and Edge the notification was seen too. Not tried yet: iPhones, iPads, Macs and Android phones, and a
> press by a person.

## From the page

```ts
import { notify } from '@okeru/pwa';

await notify({ title: 'Your video is ready', body: 'It took 3 minutes', open: '/videos' });
```

The person is asked first if they were not yet. Browsers only allow that question right after a press on a button, so the
first `notify()` belongs there. It works while the app is open, also in the background. A phone may stop an app in the
background, so send what must arrive from the server.

`notify()` says `'on'` when it is shown, and otherwise [why not](#2-a-button-in-the-page). [What it can
have](#what-a-notification-can-have) is the same as from the server.

## From the server: try it with Vite

With the [plugin of Vite](frameworks/react.md) there is nothing to set up. Put `<button id="notify">` into the page, and
open the development server at `http://localhost`:

```ts
import { startPush } from '@okeru/pwa';

document.querySelector('#notify')!.addEventListener('click', () => void startPush());
```

Press the button, allow the notifications, and send one from another terminal:

```sh
bunx okeru push "Hello" --open /inbox
```

The plugin stands in for your server here, with a key of its own. As soon as your own server answers at `/okeru-push`,
such as through `server.proxy`, that one is asked instead, and you send from there.

## 1. Make the key, once

```sh
bunx okeru push-key
```

This writes `OKERU_PUSH_KEY` into `.env.local`, or into the `.dev.vars` or `.env` you have. A file that is in Git is left
alone, and one that Git would take is added to `.gitignore`. Give the value, which is what stands after the `=`, to your
server as the environment variable or secret `OKERU_PUSH_KEY`.

A new key ends all sign-ups, so keep it. If you tried it with Vite before, press the button once more: the key was another
one then.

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

| State           | What it means                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'on'`          | notifications are on                                                                                                                                          |
| `'off'`         | they are not, and can be turned on                                                                                                                            |
| `'refused'`     | the person said no. Only the settings of the browser change that                                                                                              |
| `'install'`     | an iPhone or iPad where the app is not on the Home Screen yet, or a page opened inside another app, such as LINE. Show [how to install it](install-button.md) |
| `'unsupported'` | this browser has no notifications                                                                                                                             |

Call `startPush()` from a press on a button. Browsers refuse or hide the question otherwise, and after a “no” the page
cannot ask again. Say first what the notifications are for.

## 3. The server

`createPush()` runs wherever `fetch()` does, also on Cloudflare Workers. What it needs from you is a place to keep the
devices. This example has the database of Bun. Any other will do:

```ts
// push.ts
import { Database } from 'bun:sqlite';

import { createPush, type PushDevice } from '@okeru/pwa/push';

const db = new Database('app.db');
db.run('CREATE TABLE IF NOT EXISTS devices (endpoint TEXT PRIMARY KEY, person TEXT, device TEXT)');

export const push = createPush<string>({
  key: process.env['OKERU_PUSH_KEY'],
  // While developing, the address there, such as http://localhost:3000
  site: 'https://app.example.com',
  save: (device, person) =>
    db.run('REPLACE INTO devices VALUES (?, ?, ?)', [
      device.endpoint,
      person,
      JSON.stringify(device),
    ]),
  // Only their own. `send()` gives no person, for a device that is gone
  remove: (endpoint, person) =>
    db.run('DELETE FROM devices WHERE endpoint = ? AND person = ifnull(?, person)', [
      endpoint,
      person ?? null,
    ]),
});

/** Sends to all devices of one person. */
export async function tell(person: string, title: string): Promise<void> {
  const rows = db.query('SELECT device FROM devices WHERE person = ?').all(person) as {
    device: string;
  }[];
  const devices: PushDevice[] = rows.map(({ device }) => JSON.parse(device));
  await push.send(devices, { title, open: '/inbox' });
}
```

Then hand what comes to `/okeru-push` to `push.answer()`. `personOf()` stands for your own way to find out who is signed in:

hono:

```jsx
app.all('/okeru-push', async (c) => push.answer(c.req.raw, await personOf(c.req.raw)));
```

Next.js:

```jsx
import { push } from '../../push';
// app/okeru-push/route.js
import { personOf } from '../../session';

export const GET = async (request) => push.answer(request, await personOf(request));
export { GET as POST, GET as DELETE };
```

Astro:

```jsx
// src/pages/okeru-push.js
import { push } from '../push';
import { personOf } from '../session';

export const prerender = false;
export const ALL = async ({ request }) => push.answer(request, await personOf(request));
```

SvelteKit:

```jsx
// src/routes/okeru-push/+server.js
import { push } from '#lib/server/push';
import { personOf } from '#lib/server/session';

export const fallback = async ({ request }) => push.answer(request, await personOf(request));
```

Nuxt:

```jsx
// server/routes/okeru-push.js, with push.js and session.js in server/utils
export default defineEventHandler(async (event) => {
  const request = toWebRequest(event);
  return push.answer(request, await personOf(request));
});
```

- Each of these was tried in its development server. For the service worker there, run `okeru clean` before it starts, as
  the pages of the [frameworks](frameworks/index.md) say. The plugin of Vite and the module of Nuxt need no command
- `answer()` takes a standard `Request` and gives a `Response`, so it fits other servers too. Its second argument is
  handed on to `save()` and `remove()`. **Take it from the session, and never from what the page says**. For
  somebody who is not signed in, answer 401 yourself and leave `answer()` out
- `remove()` is called when somebody turns notifications off, and by `send()` for devices that are gone. Only `send()` gives it no
  person
- `send()` gives `{ sent, gone, failed }`. `gone` has the addresses of devices that are signed up no more, and `failed` the devices it did not work for this time, with the reason
- The route may have another address: `startPush({ server: '/api/push' })`
- Only the push services of Google, Mozilla, Microsoft and Apple are called. An address of any other host is refused, so
  that nobody can make your server call one inside your network

### Cloudflare Workers

Put the key there with `bunx wrangler secret put OKERU_PUSH_KEY`, and make a D1 database with the table of the example
above, bound as `DB`:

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
    remove: (endpoint, person) =>
      DB.prepare('DELETE FROM devices WHERE endpoint = ? AND person = ifnull(?, person)')
        .bind(endpoint, person ?? null)
        .run(),
  });
```

In the route, call `pushOf(env).answer(request, person)`. Each device is one request of the Worker, and
[a Worker may make only so many](https://developers.cloudflare.com/workers/platform/limits/). For many devices, send in
parts, such as with Queues.

## What a notification can have

| Name      | What it does                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| `title`   | the first line. The only one that is needed                                                                   |
| `body`    | the text                                                                                                      |
| `open`    | the page a press opens. Left out, it is the home page of the app                                              |
| `icon`    | a small picture beside the text. Safari shows the icon of the app instead                                     |
| `image`   | a large picture, such as a photo. Only Chrome, Edge and other Chromium browsers have it, and not every system |
| `badge`   | the number on the icon of the app. `0` takes it away                                                          |
| `tag`     | a notification takes the place of the one before with the same tag. iPhones may show both                     |
| `silent`  | without a sound                                                                                               |
| `buttons` | up to two `{ title, open }`. Not every browser shows them                                                     |
| `urgent`  | wakes a sleeping phone. For what cannot wait. Only from the server                                            |
| `hours`   | for how long it waits for a device that is off, up to 672, which it is when left out. Only from the server    |

Pictures and buttons are missing in some browsers, so write a text that is enough without them.

> [!WARNING]
> A notification is shown on the lock screen, where anyone can read it. And a device that was not signed off gets those of
> the person before, also after they signed out: [Signing in](signing-in.md) has the way to sign out.

## With `web-push` or a service

`startPush(key)` with a public VAPID key gives what the browser gave, for a server with `web-push` or a service. Keeping it
and sending are up to you there:

- Call `startPwa()` before it
- It gives `undefined` when the person said no, or the browser cannot do it
- Call it again whenever the app opens and `Notification.permission` is `'granted'`, since the address changes now and then

Messages have to be in the form of [Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/). **Any
other form is not shown.**

```json
{ "web_push": 8030, "notification": { "title": "Hello", "navigate": "https://app.example.com/" } }
```

Keys you have from `web-push` work with `createPush()` too: `OKERU_PUSH_KEY` is the public key, a dot, and the private key.

## In a window of @okeru/webview

`notify()` works there too, also [at a time](../webview/notifications.md#at-a-time). `startPush()` needs to be told [where the server is](../webview/notifications.md#from-a-server). The server is the same, and one `send()` reaches both.

### Where notifications wait for a window

A window asks the server for its notifications, and until then they wait there: in its memory, up to 50 for each window. A server that starts anew often, or that is more than one process, needs a place in its database:

```ts
// push.ts
import { Database } from 'bun:sqlite';

import type { PushQueue, WaitingNotice } from '@okeru/pwa/push';

const db = new Database('app.db');
db.run('CREATE TABLE IF NOT EXISTS waiting (id TEXT PRIMARY KEY, endpoint TEXT, text TEXT)');

/** For `createPush({ …, queue })`. */
export const queue: PushQueue = {
  add: ({ id, endpoint, text }) =>
    db.run('INSERT INTO waiting VALUES (?, ?, ?)', [id, endpoint, text]),
  all: (endpoint) =>
    db
      .query<WaitingNotice, [string]>('SELECT * FROM waiting WHERE endpoint = ? ORDER BY rowid')
      .all(endpoint),
  remove: (ids) => ids.forEach((id) => db.run('DELETE FROM waiting WHERE id = ?', [id])),
};
```

- Each open app holds one request, which the server answers after 8 seconds at most. While it does, `all()` is called every 2 seconds
- `endpoint` is a secret here: whoever has it can read what is sent to that window. Do not show it to others
- Nobody says when an app was removed. Delete what has waited for longer than you want

## iPhones

Apple allows this from iOS 16.4 on, and only for an app that was added to the Home Screen. `startPush()` and `renewPush()` say `'install'` before
that.
