# 通知

サーバーからメッセージを送り、アプリを閉じていても端末に表示します。

> [!NOTE]
> 確かめてあるのは、試験から直接渡したメッセージを Chromium で通知にするところまでです。Google・Apple・Mozilla のサーバーを通って届くこと、人が通知を押すこと、iPhone での動きは確かめていません。頼りにする前に、本物の端末で試してください。

## 1. 鍵を 1 回だけ作る

```sh
npm install web-push
npx web-push generate-vapid-keys
```

公開鍵は画面で使います。秘密鍵はサーバーだけに置き、画面のコードや Git に入れないでください。鍵を作り直すと、それまでの登録はすべて使えなくなります。

## 2. 画面で許可をもらう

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

- 先に `startPwa()` を呼んでおきます
- `startPush()` は、ボタンを押したときに呼びます。そうしないとブラウザが確認を出しません。一度断られると、画面からはもう聞けないので、何の通知かを先に伝えてください
- `renewSignUp()` は、ログインしている人がアプリを開いたときに呼びます。端末の宛先は、ときどき変わるためです
- `stopPush()` で止まります。通知を切るスイッチを付けるなら、切ったことを覚えておき、`renewSignUp()` を呼ばないでください。ブラウザの許可は残ったままだからです

## 3. サーバーから送る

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

メッセージの形は [Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/) です。Safari は自分で読み、ほかのブラウザでは okeru が表示します。`web_push`・`title`・`navigate` は必ず要ります。**ほかの形のメッセージは表示されません。** `app_badge` で、アイコンに数字を付けられます。

> [!WARNING]
> 通知はロック画面にも出るので、誰でも読めます。また、通知を止めていない端末には、前に使っていた人への通知が届き続けます。ログアウトの書き方は[ログイン](signing-in.md)にあります。

## サーバー無しで試す

Chrome の開発者ツールの **Application → Service workers** に「Push」という欄があります。通知を許可してから、これを入れてボタンを押してください。

```json
{ "web_push": 8030, "notification": { "title": "Hello", "navigate": "/" } }
```

## iPhone

Apple がこれを許しているのは iOS 16.4 からで、ホーム画面に追加したアプリだけです。追加する前は `canPush()` が `false` なので、代わりに[追加の手順](install-button.md)を出してください。
