# ログイン

つながらないときのために残したものは、消さない限り、ログアウトしても端末に残ります。その端末を次に使う人が、パスワードも通信も無しに読めてしまいます。

> [!CAUTION]
> **ログインのあるアプリで `keep`・`visited`・`resend`・`onReceived()` のどれかを使うなら、ログアウトのときに必ず `forget()` を呼んでください。** 本人だけの情報は残していないつもりのときも、呼んでください。

## ログアウトの書き方

```ts
import { outbox, startPwa, stopPush } from '@okeru/okeru';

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

- `forget()` は、残したページと返事、まだ送れていないもの、ほかのアプリから共有されたものを消します。ビルドで出たファイルは誰にとっても同じなので、残ります
- 呼ぶのは、サーバーに伝えた**あと**です。逆にすると、開いたままの画面がまた残されることがあります
- サーバーに届かなかったときも呼びます。`signOut()` が `false` を返したら、サーバーの側のログインは続いています。そのことを画面に出し、もう一度試せるようにしてください
- `stopPush()` は、この端末への通知を止めます。`forget()` では止まりません。通知を使わないなら消してかまいません
- 終わったら、`location.href = '/'` などで、本人だけの情報が無いページへ移ってください

**ログインの期限が切れただけでは**、何も消えません。ログインの画面を開いたときなど、別の人がログインできるようになる前にも `forget()` を呼んでください。呼ばないと、送れずに残っていたものが、次の人の名前で送られます。

## 本人だけのページと返事

サーバーが「本人だけのもの」と印を付けたものは、`signedIn: true` と書くまで残しません。

```ts
// vite.config.ts
import { okeru } from '@okeru/okeru/vite';

export default {
  plugins: [
    okeru({
      visited: ['/articles/*', { path: '/mypage/*', signedIn: true }],
      keep: { '/api/me/*': { how: 'network-first', signedIn: true } },
    }),
  ],
};
```

コマンドでは、ページについて `--visited-signed-in '/mypage/*'` と書けます。

| サーバーの返事                                                                                                   | `signedIn` 無し                      | `signedIn` あり |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------ | --------------- |
| `Cache-Control: private`、`Vary: Cookie`、`Vary: Authorization`、または `Authorization` を付けて頼んだものの返事 | 残さない                             | 残す            |
| `Cache-Control: no-store`                                                                                        | 残さない                             | 残さない        |
| どれも無い                                                                                                       | **本人だけの情報でも、残してしまう** | 残す            |

> [!CAUTION]
> 危ないのは最後の行です。Cookie を見て本人だけの返事を作るのに、**印を付けていない**サーバーはたくさんあり、okeru からは見分けられません。このとき `signedIn` を書き忘れても、残らないわけではなく、エラーも出ません。誰がログインしているかで変わる返事には、サーバーで必ず `Cache-Control: private` を付けてください。

```ts
// server.ts
import { Hono } from 'hono';

export const app = new Hono();

app.use('/api/me/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'private');
});
```

口座の残高のように、端末に決して残してはいけないものには `no-store` を付けます。

## 自分の目で確かめる

ログインして本人だけのページを開き、ログアウトします。そのあと通信を切って、同じアドレスをもう一度開きます。オフラインのページが出て、本人の情報が何も見えなければ大丈夫です。Chrome の開発者ツールの **Application → Cache storage** に、名前に `:data:` を含むものが残っていないことも見てください。
