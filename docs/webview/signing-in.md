# Signing in

The page is in the app and not on your server, so the cookies of your server are cookies of another site to it. Sign in with a token instead, and keep that with [`setSecret()`](secrets.md).

With an address and a password, send them to your server with `fetch()`, and keep the token that comes back. The server has to stand in [`connect`](connect.md), and has to [allow the page](faq.md#my-server-refuses-what-the-app-asks).

## With Google, GitHub or a company account

These sign in on a page of their own (OAuth). `signInAt()` opens it in the browser of the person, where they may be signed in already, and gives you the link that brings them back into the app:

1. The app opens the address of the service in the browser
2. The person signs in there
3. The service sends the browser to `notes://signed-in?code=…`, and that [link opens the app](links.md)
4. The app comes to the front, and gets a token for the code

Write what the link begins with into the manifest:

```json
{
  "name": "Notes",
  "protocol_handlers": [{ "protocol": "notes", "url": "/?link=%s" }]
}
```

Say where the app may connect to, and that it keeps secrets:

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    id: 'io.example.notes',
    connect: ['https://login.example.com'],
    allow: { secrets: '' },
  },
});
```

Then, in the page:

```ts
import { appFetch, setSecret, signInAt } from '@okeru/webview/page';

const SERVER = 'https://login.example.com';
const CLIENT = 'notes-desktop';
const BACK = 'notes://signed-in';

const textOf = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const random = (): string => textOf(crypto.getRandomValues(new Uint8Array(32)));

export async function signIn(): Promise<boolean> {
  const [state, verifier] = [random(), random()];
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const address = new URL('/authorize', SERVER);
  address.search = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT,
    redirect_uri: BACK,
    state,
    code_challenge: textOf(new Uint8Array(hash)),
    code_challenge_method: 'S256',
  }).toString();

  const link = await signInAt(address.href, BACK);
  // The person has begun anew
  if (link === undefined) return false;
  const said = new URL(link).searchParams;
  const code = said.get('code');
  // Any website can open such a link. Only the one that this app has asked for counts
  if (code === null || said.get('state') !== state) return false;

  const answer = await appFetch(`${SERVER}/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: CLIENT,
      redirect_uri: BACK,
      code,
      code_verifier: verifier,
    }),
  });
  if (!answer.ok) throw new Error(`signing in did not work: ${answer.status}`);
  const { refresh_token: token } = await answer.json();
  await setSecret('token', token);
  return true;
}
```

Call `signIn()` from a button, and leave that button usable: nobody tells the app when the person closes the page in the browser. When you call `signInAt()` again, the one before gives `undefined`.

Replace `SERVER`, the two paths and `CLIENT` by what your service tells you, and enter `notes://signed-in` there as the address to return to. If it takes only `https` addresses, as Google does for a website, let your server lead on to `notes://…`. [This server](../mobile/signing-in.md#with-your-own-server) does that, for `@okeru/mobile` as well as here: `signInAt()` is the same in both.

- **Never put a client secret into the app.** Whoever has the app can read it. `code_challenge` (PKCE) is there so that none is needed. If the service insists on a secret, let a server of yours get the token
- `state` has to be compared, as above. Otherwise, any website could sign the person in to an account of its own
- Two apps can have the same link. PKCE sees to it that another one cannot use the code
- Do not show the page of the service in an `<iframe>` or in a [window of the app](connect.md#other-sites-in-a-window-of-the-app). Many services refuse that, and nothing leads back from there to your page

## Try it

The link goes only to the page that waits for it. When the app was closed meanwhile, it opens the page in the manifest instead, as [any other link](links.md) does.

The system knows the link only once the app is [installed](installer.md), and not in `dev`. [Links that open the app](links.md#try-it) shows how to start a finished app with a link by hand.

We have not tried this with a real service yet.

## Signing out

Tell the server that the token is no longer good, call `setSecret('token', null)`, and remove what is personal from `localStorage` and IndexedDB. Removing the app [does not remove them](storage.md#what-keeps-it-and-what-loses-it).
