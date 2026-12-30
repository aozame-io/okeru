# ログアウトと個人データ

オフライン用にキャッシュしたデータは、明示的に削除しない限り、ログアウトしても端末に残ります。次にその端末を使う人が、パスワードなしで、オフラインのままデータを読めてしまいます。

> [!CAUTION]
> **ログイン機能のあるアプリで `keep`、`visited`、`resend`、`onReceived()` のいずれかを使う場合は、ログアウト時に必ず `forget()` を呼び出してください。** 個人データはキャッシュしていないと思っている場合も同様です。

## ログアウト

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

- `forget()` は、キャッシュしたページとレスポンス、送信待ちのデータ、ほかのアプリから共有されたデータを削除します。ビルドで出力されたファイルは、すべてのユーザーに共通なので削除しません
- `forget()` は、サーバーへのログアウトのリクエストの**あと**に呼び出します。順序を逆にすると、開いたままのページが再びキャッシュされることがあります
- サーバーに接続できなかった場合も `forget()` を呼び出します。`signOut()` が `false` を返したときは、サーバー側のセッションがまだ有効です。そのことをユーザーに伝え、もう一度ログアウトできるようにしてください
- `stopPush()` は、この端末への通知を解除します。`forget()` では解除されません。通知を使っていない場合は不要です
- 処理が終わったら、`location.href = '/'` などで、個人データを含まないページに移動してください

**セッションの有効期限が切れただけでは**、データは削除されません。ログインページを開いたときなど、別のユーザーがログインできるようになる前にも `forget()` を呼び出してください。呼び出さないと、送信待ちのデータが次のユーザーの名義で送信されてしまいます。

## ユーザーごとのページとレスポンス

サーバーが「特定のユーザー専用」と示しているページやレスポンスは、`signedIn: true` を指定しない限りキャッシュしません。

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

コマンドラインでは、ページに対して `--visited-signed-in '/mypage/*'` と指定できます。`keep` の `signedIn` は、[okeru.config.ts](api/options.md#コマンドラインで指定できない設定) に書きます。

| サーバーのレスポンス                                                                                                                    | `signedIn` なし                            | `signedIn` あり  |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------------- |
| `Cache-Control: private`、`Vary: Cookie`、`Vary: Authorization` のいずれかがある、または `Authorization` 付きのリクエストへのレスポンス | キャッシュしない                           | キャッシュする   |
| `Cache-Control: no-store`                                                                                                               | キャッシュしない                           | キャッシュしない |
| 上記のどれにも当てはまらない                                                                                                            | **個人データを含んでいてもキャッシュする** | キャッシュする   |

> [!CAUTION]
> 特に注意が必要なのは最後の行です。Cookie をもとにユーザーごとのレスポンスを返していても、**それをヘッダーで示していない**サーバーは多く、okeru には判別できません。この場合は、`signedIn` を指定していなくても個人データがキャッシュされ、エラーも出ません。ログイン中のユーザーによって内容が変わるレスポンスには、サーバー側で必ず `Cache-Control: private` を付けてください。

```ts
// server.ts
import { Hono } from 'hono';

export const app = new Hono();

app.use('/api/me/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'private');
});
```

口座の残高のように、端末に決して残してはならないデータには `no-store` を付けます。

## 動作を確認する

ログインしてユーザー専用のページを開き、ログアウトします。その後、ネットワークを切断して同じ URL をもう一度開きます。オフライン用のページが表示され、個人データがまったく表示されなければ問題ありません。Chrome の場合は、デベロッパーツールの **Application → Cache storage** に、名前に `:data:` を含むキャッシュが残っていないことも確認してください。
