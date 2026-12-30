# 通知

通知は、アプリを開いている間ならページから、アプリを閉じている間でもサーバーから表示できます。タイトル、本文、画像、ボタンの指定方法は、どちらも同じです。

> [!NOTE]
> Google、Microsoft、Mozilla の実際のプッシュサービスを使い、Linux の Chrome、Edge、Firefox で、登録と送信を確認しました。Chrome と Edge では、通知の表示も確認しています。iPhone、iPad、Mac、Android での動作と、人が通知を押したときの動作は、まだ確認していません。

## ページから表示する

```ts
import { notify } from '@okeru/pwa';

await notify({ title: 'Your video is ready', body: 'It took 3 minutes', open: '/videos' });
```

まだ許可を求めていない場合は、先に許可を求めます。ブラウザが許可を求められるのは、ボタンが押された直後だけです。最初の `notify()` は、ボタンが押されたときに呼び出してください。アプリを開いていれば、バックグラウンドでも表示できます。ただし、スマートフォンではバックグラウンドのアプリが停止することがあるため、必ず届けたいものはサーバーから送信してください。

`notify()` は、表示すると `'on'` を返します。表示しなかった場合は、[その理由](#2-ページにボタンを置く)を返します。[指定できる項目](#通知に指定できる項目)は、サーバーから送信する場合と同じです。

## サーバーから送信する: Vite で試す

[Vite のプラグイン](frameworks/react.md)を使っていれば、準備は必要ありません。ページに `<button id="notify">` を置き、開発サーバーを `http://localhost` で開きます。

```ts
import { startPush } from '@okeru/pwa';

document.querySelector('#notify')!.addEventListener('click', () => void startPush());
```

ボタンを押して通知を許可し、別のターミナルから送信します。

```sh
bunx okeru push "Hello" --open /inbox
```

開発中は、プラグインがサーバーの代わりをします。鍵も開発用のものが自動で作られます。`server.proxy` などを通じて自分のサーバーが `/okeru-push` に応答するようになると、そちらが使われます。その場合は、自分のサーバーから送信してください。

## 1. 鍵を作る（最初の 1 回だけ）

```sh
bunx okeru push-key
```

`.env.local` に `OKERU_PUSH_KEY` を書き込みます。`.dev.vars` か `.env` がすでにあれば、そちらに追加します。Git にコミット済みのファイルには書き込みません。書き込んだファイルが Git の除外対象になっていなければ、`.gitignore` に追加します。本番のサーバーには、`=` より後ろの値を、環境変数またはシークレットの `OKERU_PUSH_KEY` として設定してください。

鍵を作り直すと、それまでの登録はすべて無効になるため、大切に保管してください。先に Vite で試していた場合は、鍵が開発用のものから変わるため、もう一度ボタンを押して登録し直してください。

## 2. ページにボタンを置く

```ts
import { renewPush, startPush, stopPush } from '@okeru/pwa';

const button = document.querySelector<HTMLButtonElement>('#notify')!;

/** Call it when the app opens and someone is signed in. It never asks the person. */
export async function showButton(): Promise<void> {
  const state = await renewPush();
  button.hidden = state !== 'off' && state !== 'on';
  button.textContent = state === 'on' ? 'Turn notifications off' : 'Tell me about news';
}

button.addEventListener('click', async () => {
  if ((await renewPush()) === 'on') await stopPush();
  else await startPush();
  await showButton();
});
```

`startPush()` は、ユーザーに許可を求め、端末をサーバーに登録します。`renewPush()` は、端末の現在の宛先 URL（`endpoint`）をサーバーに伝えます。宛先 URL は、ブラウザによって変更されることがあるためです。どちらも、次のいずれかの状態を返します。

| 状態            | 意味                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'on'`          | 通知はオン                                                                                                                                        |
| `'off'`         | 通知はオフ。オンにできる                                                                                                                          |
| `'refused'`     | ユーザーが拒否した。変更できるのはブラウザの設定だけ                                                                                              |
| `'install'`     | iPhone または iPad でホーム画面に追加されていないか、LINE などのアプリ内ブラウザで開かれている。[インストールの手順](install-button.md)を表示する |
| `'unsupported'` | このブラウザは通知に対応していない                                                                                                                |

`startPush()` は、ボタンが押されたときに呼び出してください。それ以外のタイミングでは、ブラウザが許可を求める画面を表示しないか、目立たない形で表示します。また、一度拒否されると、ページから再び許可を求めることはできません。何のための通知かを先に説明してください。

## 3. サーバーを用意する

`createPush()` は、`fetch()` のある環境ならどこでも動きます。Cloudflare Workers でも使えます。自分で用意するのは、登録された端末の情報の保存先だけです。次の例では Bun のデータベースを使っていますが、ほかのデータベースでもかまいません。

```ts
// push.ts
import { Database } from 'bun:sqlite';

import { createPush, type PushDevice } from '@okeru/pwa/push';

const db = new Database('app.db');
db.run('CREATE TABLE IF NOT EXISTS devices (endpoint TEXT PRIMARY KEY, person TEXT, device TEXT)');

export const push = createPush<string>({
  key: process.env['OKERU_PUSH_KEY'],
  // While developing, the address there, such as http://localhost:3000
  site: 'https://app.example.com',
  save: (device, person) =>
    db.run('REPLACE INTO devices VALUES (?, ?, ?)', [
      device.endpoint,
      person,
      JSON.stringify(device),
    ]),
  // Only their own. `send()` gives no person, for a device that is gone
  remove: (endpoint, person) =>
    db.run('DELETE FROM devices WHERE endpoint = ? AND person = ifnull(?, person)', [
      endpoint,
      person ?? null,
    ]),
});

/** Sends to all devices of one person. */
export async function tell(person: string, title: string): Promise<void> {
  const rows = db.query('SELECT device FROM devices WHERE person = ?').all(person) as {
    device: string;
  }[];
  const devices: PushDevice[] = rows.map(({ device }) => JSON.parse(device));
  await push.send(devices, { title, open: '/inbox' });
}
```

続いて、`/okeru-push` へのリクエストを `push.answer()` に渡します。`personOf()` は、ログイン中のユーザーを調べる自作の関数です。

hono:

```jsx
app.all('/okeru-push', async (c) => push.answer(c.req.raw, await personOf(c.req.raw)));
```

Next.js:

```jsx
import { push } from '../../push';
// app/okeru-push/route.js
import { personOf } from '../../session';

export const GET = async (request) => push.answer(request, await personOf(request));
export { GET as POST, GET as DELETE };
```

Astro:

```jsx
// src/pages/okeru-push.js
import { push } from '../push';
import { personOf } from '../session';

export const prerender = false;
export const ALL = async ({ request }) => push.answer(request, await personOf(request));
```

SvelteKit:

```jsx
// src/routes/okeru-push/+server.js
import { push } from '#lib/server/push';
import { personOf } from '#lib/server/session';

export const fallback = async ({ request }) => push.answer(request, await personOf(request));
```

Nuxt:

```jsx
// server/routes/okeru-push.js, with push.js and session.js in server/utils
export default defineEventHandler(async (event) => {
  const request = toWebRequest(event);
  return push.answer(request, await personOf(request));
});
```

- どの例も、それぞれの開発サーバーで動作を確認しています。開発中にサービスワーカーを動かすには、[フレームワーク](frameworks/index.md)の各ページのとおり、起動前に `okeru clean` を実行します。Vite のプラグインと Nuxt のモジュールを使う場合は不要です
- `answer()` は標準の `Request` を受け取り、`Response` を返します。この 2 つを扱えるサーバーなら、ほかのものでも使えます。2 つ目の引数は、そのまま `save()` と `remove()` に渡されます。**ユーザーの ID は、必ずセッションから取得してください。** ページから送られた値を使ってはいけません。ログインしていない場合は、`answer()` を呼び出さず、401 を返してください
- `remove()` は、ユーザーが通知をオフにしたときと、`send()` の送信時に端末の登録が無効になっていたときに呼び出されます。`send()` から呼び出されたときは、2 つ目の引数が `undefined` になります
- `send()` は `{ sent, gone, failed }` を返します。`gone` は登録が無効になっていた端末の宛先 URL、`failed` は今回送信できなかった端末とその理由です
- ルートの URL は変更できます。ページで `startPush({ server: '/api/push' })` のように指定します
- 送信先は、Google、Mozilla、Microsoft、Apple のプッシュサービスに限られます。それ以外のホストは拒否するため、社内ネットワークなどへのリクエストに悪用されることはありません

### Cloudflare Workers

鍵は `bunx wrangler secret put OKERU_PUSH_KEY` で設定します。D1 のデータベースに上の例と同じテーブルを作り、`DB` という名前でバインドしてください。

```ts
import { createPush } from '@okeru/pwa/push';

type Rows = { bind: (...values: unknown[]) => { run: () => Promise<unknown> } };
type Env = { OKERU_PUSH_KEY: string; DB: { prepare: (sql: string) => Rows } };

export const pushOf = ({ OKERU_PUSH_KEY, DB }: Env) =>
  createPush<string>({
    key: OKERU_PUSH_KEY,
    site: 'https://app.example.com',
    save: (device, person) =>
      DB.prepare('REPLACE INTO devices VALUES (?, ?, ?)')
        .bind(device.endpoint, person, JSON.stringify(device))
        .run(),
    remove: (endpoint, person) =>
      DB.prepare('DELETE FROM devices WHERE endpoint = ? AND person = ifnull(?, person)')
        .bind(endpoint, person ?? null)
        .run(),
  });
```

ルートでは、`pushOf(env).answer(request, person)` を呼び出します。送信時は、端末 1 台につき、Worker からのリクエストが 1 回発生します。[1 回の実行で送れるリクエストの数には上限がある](https://developers.cloudflare.com/workers/platform/limits/)ため、端末が多い場合は、Queues などを使って分けて送信してください。

## 通知に指定できる項目

必須なのは `title` だけです。

| 項目      | 説明                                                                                                            |
| --------- | --------------------------------------------------------------------------------------------------------------- |
| `title`   | タイトル                                                                                                        |
| `body`    | 本文                                                                                                            |
| `open`    | 通知を押したときに開くページ。省略すると、アプリのトップページ                                                  |
| `icon`    | 本文の横に表示する小さい画像。Safari では、代わりにアプリのアイコンが表示される                                 |
| `image`   | 写真などの大きい画像。Chrome や Edge などの Chromium 系ブラウザだけが対応し、OS によっては表示されない          |
| `badge`   | アプリのアイコンに付ける数字。`0` で消える                                                                      |
| `tag`     | 同じ `tag` の通知が前にあれば、置き換える。iPhone では両方表示されることがある                                  |
| `silent`  | 音を鳴らさない                                                                                                  |
| `buttons` | 通知に付けるボタン。`{ title, open }` を 2 つまで。表示しないブラウザもある                                     |
| `urgent`  | スリープ中のスマートフォンにも、すぐに届ける。急ぎの通知だけに使う。サーバーから送信する場合のみ                |
| `hours`   | 端末の電源が入っていないときに、何時間後まで届けるか。上限は 672 で、省略時も同じ。サーバーから送信する場合のみ |

画像とボタンは、表示しないブラウザがあります。文章だけで内容が伝わるようにしてください。

> [!WARNING]
> 通知はロック画面にも表示されるため、誰でも読める可能性があります。また、ログアウトしても、通知を解除しなければ、その端末には前のユーザー宛ての通知が届き続けます。ログアウト時の処理は[ログアウトと個人データ](signing-in.md)を参照してください。

## `web-push` や外部のサービスから送信する

公開鍵（VAPID）を渡して `startPush(key)` を呼び出すと、ブラウザから受け取った登録情報を返します。`web-push` や外部のサービスから送信する場合に使います。登録情報の保存と送信は、自分で行います。

- 先に `startPwa()` を呼び出してください
- ユーザーが拒否した場合と、ブラウザが対応していない場合は、`undefined` を返します
- 宛先 URL は変更されることがあるため、アプリを開くたびに、`Notification.permission` が `'granted'` なら `startPush(key)` を呼び出し直してください

メッセージは [Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/) の形式にしてください。**これ以外の形式のメッセージは表示されません。**

```json
{ "web_push": 8030, "notification": { "title": "Hello", "navigate": "https://app.example.com/" } }
```

`web-push` で作った鍵は、`createPush()` でもそのまま使えます。`OKERU_PUSH_KEY` に、公開鍵と秘密鍵をドット（`.`）でつないで設定してください。

## @okeru/webview のウィンドウで使う

`notify()` は、ウィンドウの中でも使えます。[日時も指定](../webview/notifications.md#日時を指定する)できます。`startPush()` には、[サーバーの URL の指定](../webview/notifications.md#サーバーから通知する)が必要です。サーバーは共通で、1 回の `send()` でブラウザとウィンドウの両方に送信できます。

### ウィンドウ宛ての通知の保存先

ウィンドウは、自分宛ての通知をサーバーに問い合わせて受け取ります。受け取るまでの間、通知はサーバーのメモリーに、ウィンドウごとに 50 件まで保存されます。サーバーが頻繁に再起動する場合や、複数のプロセスで動く場合は、データベースに保存してください。

```ts
// push.ts
import { Database } from 'bun:sqlite';

import type { PushQueue, WaitingNotice } from '@okeru/pwa/push';

const db = new Database('app.db');
db.run('CREATE TABLE IF NOT EXISTS waiting (id TEXT PRIMARY KEY, endpoint TEXT, text TEXT)');

/** For `createPush({ …, queue })`. */
export const queue: PushQueue = {
  add: ({ id, endpoint, text }) =>
    db.run('INSERT INTO waiting VALUES (?, ?, ?)', [id, endpoint, text]),
  all: (endpoint) =>
    db
      .query<WaitingNotice, [string]>('SELECT * FROM waiting WHERE endpoint = ? ORDER BY rowid')
      .all(endpoint),
  remove: (ids) => ids.forEach((id) => db.run('DELETE FROM waiting WHERE id = ?', [id])),
};
```

- 開いているアプリは、それぞれ常に 1 つのリクエストをサーバーに送り、応答を待ちます（ロングポーリング）。サーバーは、遅くとも 8 秒以内に応答します。その間、`all()` が 2 秒ごとに呼び出されます
- ウィンドウの `endpoint` は秘密の値です。知っている人は、そのウィンドウ宛ての通知を読めます。ほかの人に見せないでください
- アプリがアンインストールされても、サーバーには伝わりません。受け取られないまま残った古い通知は、必要に応じてデータベースから削除してください

## iPhone

Apple がプッシュ通知を許可しているのは iOS 16.4 以降で、ホーム画面に追加したアプリに限られます。追加する前は、`startPush()` と `renewPush()` が `'install'` を返します。
