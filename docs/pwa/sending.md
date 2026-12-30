# Sending later

Without a network, what a person sends is stored on the device, and sent in order when there is a network
again.

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru({ resend: ['/api/messages'] })] };
```

On the command line: `okeru --resend /api/messages`. It is for POST, PUT, PATCH and DELETE.

## Name each address

> [!CAUTION]
> Never write `/api/*`. Signing out, signing in and paying would then be stored too, and the page would take
> it for done. Someone who signs out without a network would stay signed in. Name only what may happen hours
> later.

## Send from the page

The page gets the status **202** for what was stored. `answer.ok` is `true` for it as well, so look at the
status:

```ts
export async function sendMessage(text: string): Promise<'sent' | 'waits' | 'refused'> {
  const answer = await fetch('/api/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() },
    body: JSON.stringify({ text }),
  });
  if (answer.status === 202) return 'waits';
  return answer.ok ? 'sent' : 'refused';
}
```

If your server itself answers 202, look at `answer.headers.has('okeru-waiting')` instead.

## The same thing can arrive twice

> [!CAUTION]
> The network can break after the server did its work and before the answer arrives. okeru cannot tell, and
> **sends the same request again**. Without the following, a message is posted twice, or an order is placed
> twice.

Each stored request carries an `Idempotency-Key`, which stays the same when it is sent again. okeru adds one
where the page has not, but only once the service worker runs. That is why the code above makes its own.

The server has to ignore a key it has seen. Store the key **together with** the work, in one step. Looking
first and writing afterwards leaves a gap when two arrive at once. Here with the database that is in Bun
and in Node 22.13 and later:

```ts
// server.ts
import { DatabaseSync } from 'node:sqlite';

import { Hono } from 'hono';

const db = new DatabaseSync('app.db');
db.exec('create table if not exists messages (key text primary key, text text not null)');
const save = db.prepare(
  'insert into messages (key, text) values (?, ?) on conflict (key) do nothing',
);

export const app = new Hono();

app.post('/api/messages', async (c) => {
  const key = c.req.header('idempotency-key');
  if (key === undefined) return c.text('The Idempotency-Key is missing', 400);
  const { text } = await c.req.json<{ text: string }>();
  save.run(key, text);
  return c.json({ saved: true });
});
```

A second time gets the same good answer as the first, so that it leaves the list.

For an API on another site, its CORS answer has to allow the header `Idempotency-Key`.

## Show what waits

```ts
import { outbox } from '@okeru/pwa';

const box = outbox();
const list = document.querySelector<HTMLUListElement>('#waiting')!;

const button = (label: string, press: () => Promise<void>): HTMLButtonElement => {
  const made = document.createElement('button');
  made.textContent = label;
  made.addEventListener('click', () => void press());
  return made;
};

box.subscribe((waiting) => {
  list.replaceChildren(
    ...waiting.map(({ id, since, stopped }) => {
      const item = document.createElement('li');
      item.append(new Date(since).toLocaleString());
      if (stopped !== undefined) {
        item.append(
          ` was not taken (${stopped}) `,
          button('Send again', () => box.send(id)),
          button('Drop', () => box.drop(id)),
        );
      }
      return item;
    }),
  );
});
```

`(await box.read(id))?.json()` gives back what was sent, to put it into the form again.

## When it is sent

- When the app is opened, comes back to the front, or gets its network back. Chromium can send also after the
  app was closed, which has not been tried. Safari and Firefox send when it is opened again
- What was sent first goes first. While the server answers with 5xx, 401, 408, 425 or 429, **everything
  behind it waits too**
- Any other refusal (such as 422) is not tried again. It stays in the list with its status in `stopped`
- After a week it stops, with `stopped: 'old'`
- Browsers do not tell the service worker when a page gives up on a request (`AbortController` or
  `AbortSignal.timeout()`); this was tried in Chromium, WebKit and Firefox. It may still be sent or stored, so use the same `Idempotency-Key` when you send it again

> [!WARNING]
> The request is stored with its headers. A token in `Authorization` may have run out by the time it is sent,
> and the server then answers 401 every time, which holds up everything behind it for a week. Sign in with a
> cookie for these addresses: the browser adds the cookie of the moment it is sent.

A person who signs out loses what still waits. [Signing in](signing-in.md) asks them first.
