# あとで送る

つながらないときに送ったものを端末にためておき、つながったら順に送ります。

```ts
// vite.config.ts
import { okeru } from '@okeru/okeru/vite';

export default { plugins: [okeru({ resend: ['/api/messages'] })] };
```

コマンドでは `okeru --resend /api/messages` です。POST・PUT・PATCH・DELETE が対象です。

## 送り先は 1 つずつ書く

> [!CAUTION]
> `/api/*` とは決して書かないでください。ログアウトやログイン、支払いまでためられ、画面はそれを済んだものと受け取ります。つながらずにログアウトした人は、ログインしたままになります。何時間もあとに起きても困らないものだけを書いてください。

## 画面から送る

ためられたとき、画面には status **202** が返ります。このときも `answer.ok` は `true` なので、status を見てください。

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

サーバー自身も 202 を返すなら、代わりに `answer.headers.has('okeru-waiting')` を見てください。

## 同じものが 2 回届くことがある

> [!CAUTION]
> サーバーが仕事を終え、その返事が届く前に通信が切れることがあります。okeru には区別がつかないので、**同じものをもう一度送ります**。下の対策をしないと、投稿や注文が 2 回になります。

ためたものには `Idempotency-Key` が付き、送り直しても同じ値のままです。画面で付けていなければ okeru が付けますが、それはサービスワーカーが動き出してからです。上のコードが自分で付けているのは、そのためです。

サーバーは、見たことのあるキーを無視しなければなりません。キーは、仕事の結果と**一緒に、1 回で**書き込んでください。先に調べてから書くと、2 つが同時に届いたときにすり抜けます。例では、Node 22.13 以上に入っているデータベースを使います。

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

2 回目にも、1 回目と同じ成功の返事をします。そうしないと、送り待ちから消えません。

よそのサイトの API に送るなら、その CORS の返事で `Idempotency-Key` ヘッダーを許す必要があります。

## 送り待ちを見せる

```ts
import { outbox } from '@okeru/okeru';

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

`(await box.read(id))?.json()` で送った中身を取り出し、入力欄に戻せます。

## いつ送るか

- アプリを開いたとき、画面に戻ったとき、つながったときです。Chromium にはアプリを閉じたあとにも送る仕組みがありますが、まだ確かめていません。Safari と Firefox では、次に開いたときに送ります
- 先に送ったものから順に送ります。サーバーが 5xx・401・408・425・429 を返している間は、**後ろのものも全部待ちます**
- ほかの理由で断られたもの（422 など）は、送り直しません。`stopped` に status が入って、一覧に残ります
- 1 週間たつと、`stopped: 'old'` になって止まります

> [!WARNING]
> ためるときは、ヘッダーもそのまま残します。`Authorization` のトークンは、送るころには期限が切れているかもしれません。するとサーバーは毎回 401 を返し、後ろのものも 1 週間止まります。ここに書く送り先では、Cookie でログインを見分けてください。Cookie なら、送るときのものをブラウザが付けます。

ログアウトすると、送り待ちは消えます。[ログイン](signing-in.md)のコードは、その前に本人に確かめます。
