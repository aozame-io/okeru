# Signing in

What is kept for use without a network stays on the device when someone signs out, unless you remove it. The
next person at that device could read it, without a password and without a network.

> [!CAUTION]
> **If people sign in to your app and you use `keep`, `visited`, `resend` or `onReceived()`, call `forget()`
> when they sign out.** Do it also when you think that nothing kept is personal.

## Signing out

```ts
import { outbox, startPwa, stopPush } from '@okeru/pwa';

const pwa = startPwa();
const box = outbox();

/** Says whether the server knows. */
export async function signOut(): Promise<boolean> {
  if (box.get().length > 0 && !confirm('Some things were not sent yet. Drop them?')) return false;
  let ended = false;
  try {
    const device = await stopPush();
    const answer = await fetch('/api/sign-out', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ device }),
    });
    ended = answer.ok;
  } catch {
    // Without a network the session goes on at the server
  }
  await pwa.forget();
  return ended;
}
```

- `forget()` removes the kept pages and answers, what still waits to be sent, and what other apps shared. The
  files of the build stay, since they are the same for everyone
- It comes **after** the server was told. The other way round, a page that is still open could be kept again
- It is called also when the server could not be reached. Where `signOut()` gives `false`, the session at the
  server still goes on: say so, and let the person try again
- `stopPush()` ends the notifications of this device, which `forget()` does not. Leave it out if you send none
- Go to a page without personal data afterwards: `location.href = '/'`

**A session that runs out** does not remove anything by itself. Call `forget()` also when your page to sign in
opens, or before somebody else can sign in. What waited to be sent would otherwise go out in the name of the
next person.

## Pages and answers for one person

okeru leaves out what the server marks as personal, until you write `signedIn: true`:

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default {
  plugins: [
    okeru({
      visited: ['/articles/*', { path: '/mypage/*', signedIn: true }],
      keep: { '/api/me/*': { how: 'network-first', signedIn: true } },
    }),
  ],
};
```

On the command line, `--visited-signed-in '/mypage/*'` does this for pages. Write `signedIn` of `keep` into [okeru.config.ts](api/options.md#more-than-the-command-line-can-say).

| What the server sends                                                                                           | Without `signedIn`                 | With it  |
| --------------------------------------------------------------------------------------------------------------- | ---------------------------------- | -------- |
| `Cache-Control: private`, `Vary: Cookie`, `Vary: Authorization`, or an answer to a request with `Authorization` | not kept                           | kept     |
| `Cache-Control: no-store`                                                                                       | not kept                           | not kept |
| nothing of these                                                                                                | **kept, also when it is personal** | kept     |

> [!CAUTION]
> The last row is the dangerous one. Many servers send personal answers for a cookie **without marking them**,
> and okeru cannot see that. Forgetting `signedIn` is then no protection, and no error either. Have the
> server send `Cache-Control: private` for everything that depends on who is signed in:

```ts
// server.ts
import { Hono } from 'hono';

export const app = new Hono();

app.use('/api/me/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'private');
});
```

For what may never stay on a device, such as a bank balance, send `no-store`.

## Look for yourself

Sign in, open the personal pages, and sign out. Then switch the network off and open their addresses again.
You should see the offline page and nothing personal. In Chrome, **Application → Cache storage** in the
developer tools must not have a cache with `:data:` in its name any more.
