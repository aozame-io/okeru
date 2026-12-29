# Notifications

Your server pushes a message, and the device shows it, also while the app is closed.

> [!NOTE]
> okeru has shown notifications in Chromium for messages handed to it by the test. One that came through the
> servers of Google, Apple or Mozilla, a press by a person, and an iPhone have not been tried. Try yours on
> real devices before you count on it.

## 1. Make the keys, once

```sh
npm install web-push
npx web-push generate-vapid-keys
```

The page uses the public key. The private one stays on the server, and never goes into the page or into Git.
New keys end all sign-ups, so keep them.

## 2. Ask in the page

```ts
import { canPush, startPush } from '@okeru/pwa';

const publicKey = 'PUT YOUR PUBLIC KEY HERE';
const button = document.querySelector<HTMLButtonElement>('#notify')!;

async function signUp(): Promise<void> {
  const device = await startPush(publicKey);
  if (device === undefined) return;
  await fetch('/api/devices', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(device),
  });
}

button.hidden = !canPush() || Notification.permission !== 'default';
button.addEventListener('click', () => void signUp());

/** Call it when the app opens and someone is signed in: browsers change the address of a device now and then. */
export function renewSignUp(): void {
  if (canPush() && Notification.permission === 'granted') void signUp();
}
```

- `startPwa()` has to be called before
- Call `startPush()` from a press on a button. Browsers refuse or hide the question otherwise, and after a
  “no” the page cannot ask again. Say first what the notifications are for
- `stopPush()` ends them. If you offer a switch for it, remember that it is off and do not call
  `renewSignUp()`: the permission of the browser stays as it was

## 3. Send from the server

```ts
// push.ts
import { sendNotification, setVapidDetails, type PushSubscription } from 'web-push';

setVapidDetails(
  'mailto:you@example.com',
  process.env['VAPID_PUBLIC_KEY']!,
  process.env['VAPID_PRIVATE_KEY']!,
);

/** Gives false when the device is gone. Delete it from your list then. */
export async function notify(device: PushSubscription, title: string): Promise<boolean> {
  const message = {
    web_push: 8030,
    notification: { title, body: 'Press to read it', navigate: 'https://app.example.com/inbox' },
  };
  try {
    await sendNotification(device, JSON.stringify(message));
    return true;
  } catch (error) {
    const status = error instanceof Error && 'statusCode' in error ? error.statusCode : undefined;
    if (status === 404 || status === 410) return false;
    throw error;
  }
}
```

The message has the form of [Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/),
which Safari reads by itself and okeru shows in the other browsers. `web_push`, `title` and `navigate` have to
be there. **A message in any other form is not shown.** `app_badge` puts a number on the icon.

> [!WARNING]
> A notification is shown on the lock screen, where anyone can read it. And a device that is not signed off
> gets those of the person before: [Signing in](signing-in.md) has the way to sign out.

## Try it without a server

In the developer tools of Chrome, **Application → Service workers** has a field “Push”. After you allowed
notifications, put this in and press the button:

```json
{ "web_push": 8030, "notification": { "title": "Hello", "navigate": "/" } }
```

## iPhones

Apple allows this from iOS 16.4 on, and only for an app that was added to the home screen. `canPush()` is
`false` before that, so show [how to install it](install-button.md) there.
