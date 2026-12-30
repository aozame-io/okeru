# 通知

サーバーからメッセージを送り、アプリを閉じている間も端末に通知を表示します。鍵の作成、ページのボタン、サーバーからの送信まで、okeru だけでできます。

> [!NOTE]
> TRIED

## Vite で試す

準備は必要ありません。ページにボタンを置き、開発サーバーで開きます。

```ts
import { startPush } from '@okeru/pwa';

document.querySelector('#notify')!.addEventListener('click', () => void startPush());
```

ボタンを押して通知を許可し、別のターミナルから送信します。

```sh
bunx okeru push "Hello" --open /inbox
```

開発中は、[Vite のプラグイン](frameworks/react.md)がサーバーの代わりをします。鍵も開発用のものが自動で作られます。`server.proxy` などを通じて自分のサーバーが `/okeru-push` に応答するようになると、そちらが使われます。Vite 以外の開発サーバーではサービスワーカーが動かないため、ビルドしてから確認してください。

## 1. 鍵を作る（最初の 1 回だけ）

```sh
bunx okeru push-key
```

`.env.local` に `OKERU_PUSH_KEY` を書き込みます。`.dev.vars` か `.env` がすでにあれば、そちらに追加します。ファイルが Git の対象になっている場合は、`.gitignore` にも追加します。同じ行を、本番のサーバーにシークレットとして設定してください。鍵を作り直すと、それまでの登録はすべて無効になるため、大切に保管してください。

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

`startPush()` は、ユーザーに許可を求め、端末をサーバーに登録します。`renewPush()` は、端末の現在の送信先をサーバーに伝えます。送信先は、ブラウザによって変更されることがあるためです。どちらも、次のいずれかの状態を返します。

| 状態            | 意味                                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| `'on'`          | 通知はオン                                                                                                 |
| `'off'`         | 通知はオフ。オンにできる                                                                                   |
| `'refused'`     | ユーザーが拒否した。変更できるのはブラウザの設定だけ                                                       |
| `'install'`     | iPhone または iPad で、まだホーム画面に追加されていない。[インストールの手順](install-button.md)を表示する |
| `'unsupported'` | このブラウザは通知に対応していない                                                                         |

`startPush()` は、ボタンが押されたときに呼び出してください。それ以外のタイミングでは、ブラウザが許可の確認を拒否するか、目立たない形で表示します。また、一度拒否されると、ページから再び確認することはできません。何のための通知かを先に説明してください。

## 3. サーバーを用意する

`createPush()` は、`fetch()` のある環境ならどこでも動きます。Bun、Node、Deno、Cloudflare Workers で使えます。自分で用意するのは、端末の保存先だけです。次の例では、hono と Bun のデータベースを使っています。

```ts
// push.ts
import { Database } from 'bun:sqlite';

import { createPush, type PushDevice } from '@okeru/pwa/push';

const db = new Database('app.db');
db.run('CREATE TABLE IF NOT EXISTS devices (endpoint TEXT PRIMARY KEY, person TEXT, device TEXT)');

export const push = createPush<string>({
  key: process.env['OKERU_PUSH_KEY'],
  site: 'https://app.example.com',
  save: (device, person) =>
    db.run('REPLACE INTO devices VALUES (?, ?, ?)', [
      device.endpoint,
      person,
      JSON.stringify(device),
    ]),
  remove: (endpoint) => db.run('DELETE FROM devices WHERE endpoint = ?', [endpoint]),
});

export const devicesOf = (person: string): PushDevice[] =>
  db
    .query<{ device: string }, [string]>('SELECT device FROM devices WHERE person = ?')
    .all(person)
    .map(({ device }) => JSON.parse(device));
```

ページからのリクエストには、1 つのルートで応答します。

```ts
import { Hono } from 'hono';

import { push } from './push';

const app = new Hono<{ Variables: { person: string } }>();
app.all('/okeru-push', (c) => push.answer(c.req.raw, c.get('person')));
```

通知を送りたいところで、`send()` を呼び出します。

```ts
import { devicesOf, push } from './push';

await push.send(devicesOf('aoi'), {
  title: 'A message from Ren',
  body: 'Are you coming tonight?',
  open: '/inbox',
});
```

- `answer()` は標準の `Request` を受け取り、`Response` を返します。この 2 つを扱えるサーバーなら、hono 以外でも使えます。2 つ目の引数は、そのまま `save()` に渡されます。**ユーザーの ID は、必ずセッションから取得してください。** ページから送られた値を使ってはいけません
- `remove()` は、ユーザーが通知をオフにしたときと、`send()` の送信先の端末がなくなっていたときに呼び出されます
- `send()` は `{ sent, gone, failed }` を返します。`failed` は、今回送信できなかった端末とその理由です
- ルートの URL は変更できます。ページで `startPush({ server: '/api/push' })` のように指定します
- 送信先は、Google、Mozilla、Microsoft、Apple のプッシュサービスに限られます。それ以外のホストは拒否するため、社内ネットワークなどへのリクエストに悪用されることはありません

メッセージに指定できる項目は次のとおりです。必須なのは `title` だけです。

| 項目      | 説明                                                                           |
| --------- | ------------------------------------------------------------------------------ |
| `title`   | タイトル                                                                       |
| `body`    | 本文                                                                           |
| `open`    | 通知を押したときに開くページ（`/`）                                            |
| `icon`    | 本文の横に表示する画像。Safari では、代わりにアプリのアイコンが表示される      |
| `badge`   | アプリのアイコンに付ける数字。`0` で消える                                     |
| `tag`     | 同じ `tag` の通知が前にあれば、置き換える。iPhone では両方表示されることがある |
| `silent`  | 音を鳴らさない                                                                 |
| `buttons` | 通知に付けるボタン。`{ title, open }` を 2 つまで。表示しないブラウザもある    |
| `urgent`  | 使われていないスマートフォンにも、すぐに届ける。急ぎの通知だけに使う           |
| `hours`   | 端末の電源が入っていないときに、何時間後まで届けるか（4 週間）                 |

> [!WARNING]
> 通知はロック画面にも表示されるため、誰でも読める可能性があります。また、通知を解除していない端末には、前のユーザー宛ての通知が届き続けます。ログアウト時の処理は[ログアウトと個人データ](signing-in.md)を参照してください。

### Cloudflare Workers

Worker が 1 つあれば足ります。鍵は `bunx wrangler secret put OKERU_PUSH_KEY` で設定し、端末は D1 に保存します。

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
    remove: (endpoint) => DB.prepare('DELETE FROM devices WHERE endpoint = ?').bind(endpoint).run(),
  });
```

端末 1 台につき、Worker からのリクエストが 1 回発生します。[1 回の実行で送れるリクエストの数には上限がある](https://developers.cloudflare.com/workers/platform/limits/)ため、端末が多い場合は、Queues などを使って分けて送信してください。

## 別の方法で送信するサーバーを使う

公開鍵（VAPID）を渡して `startPush(key)` を呼び出すと、サーバーへの登録は行わず、ブラウザから受け取った登録情報を返します。`web-push` や外部のサービスで送信する場合に使います。メッセージは [Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/) の形式にしてください。**これ以外の形式のメッセージは表示されません。**

```json
{ "web_push": 8030, "notification": { "title": "Hello", "navigate": "https://app.example.com/" } }
```

`web-push` で作った鍵は、`createPush()` でもそのまま使えます。`OKERU_PUSH_KEY` に、公開鍵と秘密鍵をドット（`.`）でつないで設定してください。

## @okeru/webview のウィンドウで使う

ウィンドウの中では、Web Push は使えません。サービスワーカーが動作せず、macOS の WebView も [Web Push に対応していない](https://developer.apple.com/forums/thread/760767)ためです。`renewPush()` は `'unsupported'` を返します。代わりに、[ウィンドウを閉じてもトレイで動作を続ける](../webview/closing.md)ようにして、アプリからサーバーに接続し、[`Notification`](../webview/permissions.md) で通知を表示してください。アプリが終了している間は、通知は届きません。

## iPhone

Apple がプッシュ通知を許可しているのは iOS 16.4 以降で、ホーム画面に追加したアプリに限られます。追加する前の状態は `'install'` です。
