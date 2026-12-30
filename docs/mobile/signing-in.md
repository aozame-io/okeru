# Signing in

With an address and a password, [send them to your server](server.md#sign-in) and keep the token that comes back. This page is about signing in with an account of somebody else: Google, Apple, GitHub or a company.

These services show a page of their own, and many refuse to be shown in an app's web view. `signInAt()` opens that page over your app, in the browser of the device, where the person may be signed in already. It ends with a link that leads back into the app, and gives you that link:

```ts
import { signInAt } from '@okeru/mobile/page';

const link = await signInAt('https://login.example.com/authorize?…', 'io.example.app://signed-in');
```

- The first is where the service begins
- The second is how the link begins that it ends with. Take the `id` of your app in small letters, then `://` and any words. There is nothing to set up for it in the app
- `link` is the whole link, such as `io.example.app://signed-in?code=…`, or `undefined` when the person closed the page

An iPhone asks the person first whether the app may use that site to sign in.

## With your own server

Google takes [no such link](https://developers.google.com/identity/protocols/oauth2/native-app) on Android, and most services want a secret that must never be in an app. So let the service lead back to your server, and your server lead back to the app. This works with every service, and it is the same one for your website.

```ts
// src/signIn.ts
import { signInAt } from '@okeru/mobile/page';

const SERVER = 'https://api.example.com';

const textOf = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

export async function signIn(): Promise<boolean> {
  const verifier = textOf(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = textOf(new Uint8Array(hash));

  const link = await signInAt(
    `${SERVER}/google?challenge=${challenge}`,
    'io.example.app://signed-in',
  );
  // The person closed it, or the service refused
  const code = link === undefined ? null : new URL(link).searchParams.get('code');
  if (code === null) return false;

  const answer = await fetch(`${SERVER}/api/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, verifier }),
  });
  if (!answer.ok) return false;
  const { token } = await answer.json();
  localStorage.setItem('token', token);
  return true;
}
```

Your server speaks to Google. Enter `https://api.example.com/google/back` there as the address to return to, for a client of the kind _web application_:

```ts
// server.ts
import { Hono } from 'hono';

const BACK = 'https://api.example.com/google/back';
const { GOOGLE_ID = '', GOOGLE_SECRET = '' } = process.env;
// In a real server: in its database, and only for a few minutes
const begun = new Map<string, string>();
const signedIn = new Map<string, { challenge: string; idToken: string }>();

export const app = new Hono();

app.get('/google', (c) => {
  const state = crypto.randomUUID();
  begun.set(state, c.req.query('challenge') ?? '');
  const address = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  address.search = new URLSearchParams({
    client_id: GOOGLE_ID,
    redirect_uri: BACK,
    response_type: 'code',
    scope: 'openid email',
    state,
  }).toString();
  return c.redirect(address.href);
});

app.get('/google/back', async (c) => {
  const state = c.req.query('state') ?? '';
  const code = c.req.query('code');
  const challenge = begun.get(state);
  begun.delete(state);
  if (challenge === undefined || code === undefined)
    return c.redirect('io.example.app://signed-in');
  const answer = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: GOOGLE_ID,
      client_secret: GOOGLE_SECRET,
      redirect_uri: BACK,
      code,
    }),
  });
  if (!answer.ok) return c.redirect('io.example.app://signed-in');
  const { id_token: idToken } = await answer.json();
  const own = crypto.randomUUID();
  signedIn.set(own, { challenge, idToken });
  return c.redirect(`io.example.app://signed-in?code=${own}`);
});

app.post('/api/token', async (c) => {
  const { code, verifier } = await c.req.json<{ code: string; verifier: string }>();
  const one = signedIn.get(code);
  signedIn.delete(code);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  if (one?.challenge !== Buffer.from(hash).toString('base64url')) return c.text('', 401);
  // Who it is stands in `one.idToken`. Give a token of your own for that person
  return c.json({ token: 'your own token' });
});
```

The [app has to be let in](server.md#let-the-app-in) for `/api/token`, as for the rest of your server.

- **Never put a client secret into the app.** Whoever has the app can read it
- `challenge` and `verifier` belong together (PKCE). On some Android phones another app could take the link, but without `verifier` the code in it is worth nothing
- Compare `state` on the server, as above. Otherwise, any website could sign the person in to an account of its own

## Without a server

Some services take the link of an app and need no secret, for a client of the kind _native_ or _public_. Then lead `signInAt()` to the service itself, with `io.example.app://signed-in` as `redirect_uri`, and with `state` and `code_challenge` of your own. Getting the token with `fetch()` works only when the service lets [the origin of the app](in-the-app.md#where-the-page-comes-from) in.

## In a browser

`signInAt()` works only in the app. If the same page is also your website, lead the person to the service as always there. `appSystem()` says [where the page is](in-the-app.md#whether-the-page-is-in-the-app).

It works in [`dev`](developing.md) too. The link is that of the finished app there, so there is nothing more to enter at the service. If both are on one Android phone, an older browser may ask which one to open.

## What has been tried

Coming back with the link on simulators of an iPhone and an iPad and on an Android emulator, with a small server in the place of a service. On Android also closing the page. **Not tried yet:** a real service, a real phone, and the question that an iPhone asks first.
