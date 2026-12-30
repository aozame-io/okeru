# Connect to your server

All of the page is in the app, so your server is another site to it. Three things are different from a page that your server hands out itself.

## Use the full address

`fetch('/api/items')` looks for a file in the app. Name the server. With Vite, one variable is enough for both the website and the app:

```sh
# .env.app
VITE_API=https://api.example.com
```

```ts
// src/api.ts
/// <reference types="vite/client" />

const server: string = import.meta.env['VITE_API'] ?? '';

export const api = (path: string, init?: RequestInit) => fetch(`${server}${path}`, init);
```

Build the app with the mode of that file, and the website as always:

```sh
bunx vite build --mode app
```

The server has to use `https`. Android refuses `http://`, and so does an iPhone as a rule. That also holds for a server on your own computer, so try those requests in the browser first.

## Let the app in

The page comes from `app://localhost` on iPhone and iPad, and from `https://app.localhost` on Android. Your server has to allow both (CORS). In Hono:

```ts
// server.ts
import { Hono } from 'hono';
import { cors } from 'hono/cors';

export const app = new Hono();

app.use(
  '/api/*',
  cors({
    origin: ['app://localhost', 'https://app.localhost'],
    allowHeaders: ['authorization', 'content-type'],
  }),
);
```

A server that you cannot change and that allows no other site cannot be reached from the page. Let a server of yours ask it.

## Sign in

**Cookies of your server do not arrive.** To the app they are cookies of another site, and the web views hold them back. Have the server give a token, and send it in a header:

```ts
export async function signIn(email: string, password: string): Promise<boolean> {
  const answer = await fetch('https://api.example.com/sign-in', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!answer.ok) return false;
  const { token } = await answer.json();
  localStorage.setItem('token', token);
  return true;
}

export const items = () =>
  fetch('https://api.example.com/items', {
    headers: { authorization: `Bearer ${localStorage.getItem('token') ?? ''}` },
  });
```

- `localStorage` is not encrypted by okeru, and script that somebody else got into your page can read it. Let the token run out after a while, and let the server end it when the person signs out
- **Signing in with Google, Apple and the like by a redirect does not work yet.** The link opens the browser, and there is no link back into the app. Use a password, or a code that you send by mail. If you cannot do without it, take [Capacitor](https://capacitorjs.com)

## Without a network

The app opens, but your server does not answer. Keep the last answer yourself, in `localStorage` or IndexedDB, and show it until a new one is there. `keep` of `@okeru/pwa` needs a service worker, and there is none in the app.
