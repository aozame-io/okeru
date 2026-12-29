# 通知

サーバーからプッシュメッセージを送り、アプリを閉じている間も端末に通知を表示します。

> [!NOTE]
> これまでに確認できているのは、テストから直接渡したメッセージを、Chromium で通知として表示するところまでです。Google、Apple、Mozilla のサーバーを経由したメッセージ、ユーザーによる通知のクリックやタップ、iPhone での動作は確認していません。本番で使う前に、必ず実機で試してください。

## 1. 鍵を作る（最初の 1 回だけ）

```sh
npm install web-push
npx web-push generate-vapid-keys
```

公開鍵はページで使います。秘密鍵はサーバーだけに置き、ページのコードや Git には含めないでください。鍵を作り直すと、それまでの購読はすべて無効になるため、大切に保管してください。

## 2. ページで許可を求める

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

- 先に `startPwa()` を呼び出しておく必要があります
- `startPush()` は、ボタンが押されたときに呼び出してください。それ以外のタイミングでは、ブラウザが許可の確認を拒否するか、目立たない形で表示します。また、一度拒否されると、ページから再び確認することはできません。何のための通知かを先に説明してください
- `renewSignUp()` は、ログイン済みのユーザーがアプリを開いたときに呼び出します。端末の送信先アドレスは、ブラウザによって変更されることがあるためです
- `stopPush()` は通知を解除します。通知のオン・オフを切り替えるスイッチを用意する場合は、オフにしたことを保存しておき、その間は `renewSignUp()` を呼び出さないでください。通知を解除しても、ブラウザの許可はそのまま残ります

## 3. サーバーから送信する

ページから `/api/devices` に届いた登録情報を、ユーザーごとに保存しておきます。通知を送るときは、それを次の関数に渡します。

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

メッセージの形式は [Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/) です。Safari はこの形式をそのまま解釈し、ほかのブラウザでは okeru が通知を表示します。`web_push`、`title`、`navigate` は必須です。**これ以外の形式のメッセージは表示されません。** `app_badge` を指定すると、アイコンに数字のバッジが付きます。

> [!WARNING]
> 通知はロック画面にも表示されるため、誰でも読める可能性があります。また、通知を解除していない端末には、前のユーザー宛ての通知が届き続けます。ログアウト時の処理は[ログアウトと個人データ](signing-in.md)を参照してください。

## サーバーなしで試す

Chrome のデベロッパーツールの **Application → Service workers** に「Push」という入力欄があります。通知を許可したあと、次の内容を入力してボタンを押してください。

```json
{ "web_push": 8030, "notification": { "title": "Hello", "navigate": "/" } }
```

## iPhone

Apple がプッシュ通知を許可しているのは iOS 16.4 以降で、ホーム画面に追加したアプリに限られます。追加する前は `canPush()` が `false` を返すので、代わりに[インストールの手順](install-button.md)を表示してください。
