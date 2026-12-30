# オフライン中の送信

`resend` に指定した送信先へのリクエストをオフラインのときは端末に保存し、オンラインに戻ったら順番に送信します。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru({ resend: ['/api/messages'] })] };
```

コマンドラインでは `okeru --resend /api/messages` と指定します。対象になるメソッドは POST、PUT、PATCH、DELETE です。

## 送信先は 1 つずつ指定する

> [!CAUTION]
> `/api/*` のようにまとめて指定しないでください。ログアウト、ログイン、支払いのリクエストまで保存の対象になり、ページはそれらが完了したものとして扱ってしまいます。たとえば、オフラインでログアウトしたユーザーは、実際にはログインしたままになります。何時間もあとに届いても問題のない送信先だけを指定してください。

## ページから送信する

リクエストが端末に保存された場合、ページにはステータス **202** が返ります。このときも `answer.ok` は `true` になるため、ステータスで判定してください。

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

サーバー自体が 202 を返すことがある場合は、代わりに `answer.headers.has('okeru-waiting')` で判定します。

## 同じデータが 2 回届くことがある

> [!CAUTION]
> サーバーが処理を終えたあと、レスポンスが届く前に接続が切れることがあります。okeru はこの状況を判別できないため、**同じリクエストをもう一度送信します**。以下の対策をしないと、メッセージの投稿や注文が二重に処理されます。

保存したリクエストには `Idempotency-Key` ヘッダーが付き、再送しても同じ値が使われます。ページ側で付けていない場合は okeru が付けますが、それはサービスワーカーが起動したあとに限られます。上のコードで自分でキーを作っているのはそのためです。

サーバー側では、すでに処理したキーのリクエストを無視する必要があります。キーは、処理結果と**同じトランザクションで**保存してください。先にキーの有無を調べてから書き込む方法では、2 つのリクエストが同時に届いたときに両方とも処理されてしまいます。次の例では、Bun と Node 22.13 以降に組み込まれている SQLite を使っています。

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

2 回目のリクエストにも、1 回目と同じ成功のレスポンスを返します。これにより、そのリクエストが送信待ちの一覧から削除されます。

別のサイトの API に送信する場合は、その API の CORS の設定で `Idempotency-Key` ヘッダーを許可する必要があります。

## 送信待ちのデータを表示する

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

`(await box.read(id))?.json()` を使うと送信した内容を取り出せるので、フォームに入力し直すことができます。

## 送信するタイミング

- アプリを開いたとき、アプリが前面に戻ったとき、オンラインに戻ったときに送信します。Chromium ではアプリを閉じたあとにも送信できますが、この動作は確認していません。Safari と Firefox では、次にアプリを開いたときに送信します
- 保存した順に送信します。サーバーが 5xx、401、408、425、429 を返している間は、**後続のリクエストもすべて待機します**
- それ以外のエラー（422 など）で拒否されたリクエストは再送しません。`stopped` にステータスが入った状態で一覧に残ります
- 1 週間たつと送信を中止し、`stopped` が `'old'` になります
- ページが `AbortController` や `AbortSignal.timeout()` でリクエストを取り消しても、ブラウザはサービスワーカーに知らせません（Chromium、WebKit、Firefox で確認）。取り消したリクエストが送信されたり、保存されたりすることがあります。送信し直すときは、同じ `Idempotency-Key` を使ってください

> [!WARNING]
> リクエストはヘッダーも含めて保存されます。`Authorization` に入れたトークンは、送信する時点で期限が切れている可能性があります。その場合、サーバーは毎回 401 を返し、後続のリクエストも 1 週間送信されません。ここで指定する送信先では、Cookie で認証してください。Cookie であれば、送信時点のものをブラウザが付けます。

ログアウト時に `forget()` を呼び出すと、送信待ちのデータも削除されます。[ログアウトと個人データ](signing-in.md)のコードでは、ログアウトの前にユーザーに確認しています。
