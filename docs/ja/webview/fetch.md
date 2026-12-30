# ほかのサーバーとの通信

ページの `fetch()` でほかのサイトのレスポンスを読み取るには、相手のサーバーが CORS で許可している必要があります。しかし、許可していない API や RSS、ダウンロード用のサーバーも多くあります。`appFetch()` を使うと、ページの代わりにウィンドウがサーバーと通信するため、CORS の許可がなくてもレスポンスを読み取れます。

```ts
import { appFetch } from '@okeru/webview/page';

const answer = await appFetch('https://api.example.com/items', {
  method: 'POST',
  headers: { authorization: 'Bearer …' },
  body: JSON.stringify({ name: 'milk' }),
});
const items: unknown = await answer.json();
```

引数は `fetch()` と同じで、`Response` を返します。ブラウザでは、通常の `fetch()` として動作します。自分のサーバーとだけ通信する場合は、[サーバー側で CORS を許可](faq.md#サーバーがアプリからのリクエストを拒否します)し、`fetch()` を使ってください。

## 接続先を指定する

ページのほかの通信と同じように、[`connect`](connect.md) に指定した接続先とだけ通信できます。

```sh
bunx @okeru/webview dist --id io.example.app --connect https://api.example.com
```

- [同じパソコンや、同じネットワークにある機器](connect.md#appfetch-での違い)と通信するには、`all` や `*` ではなく、その接続先か `local` を指定する必要があります
- リダイレクト先も、指定した接続先に含まれている必要があります
- 指定していない接続先との通信は `NotAllowedError` で失敗し、エラーメッセージに接続先が表示されます

接続先は、必要なものだけに絞ってください。アプリのページに悪意のあるコードが入り込んだ場合、そのコードも `appFetch()` を使えます。`local` を指定していると、ルーターなど、パスワードなしで使える機器も操作されるおそれがあります。

## レスポンスを受信しながら読み取る

`body` はストリームです。全体の受信を待たずに、届いた分から読み取れます。言語モデルの回答を、生成に合わせて少しずつ表示する場合などに使います。

```ts
import { appFetch } from '@okeru/webview/page';

export async function read(show: (text: string) => void, signal: AbortSignal) {
  const answer = await appFetch('https://api.example.com/chat', { signal });
  if (!answer.ok || answer.body === null) throw new Error(`the server said ${answer.status}`);
  const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
  let piece = await reader.read();
  while (!piece.done) {
    show(piece.value);
    piece = await reader.read();
  }
}
```

使用する `fetch` を指定できるライブラリには、`new Client({ fetch: appFetch })` のように `appFetch` を渡せます。

大きなファイルの送受信でも、メモリーはあまり使いません。`File` は少しずつ読み込みながら送信します。`body` に `ReadableStream` を渡すと、データが追加されるたびに送信します。

## API キーとログイン

- 開発者自身の API キーを、アプリに含めないでください。アプリを入手した人なら誰でも取り出せます。ユーザーに自分のキーを入力してもらうか、自分のサーバーを経由して API を呼び出してください
- ユーザーのキーは、`localStorage` ではなく [`setSecret()`](secrets.md) で保存してください
- `appFetch()` は、受け取った Cookie を保存しません。ページの `fetch()` などでウィンドウに保存された Cookie も送信しません。レスポンスの `set-cookie` は `headers` から読み取れます。Cookie を送信するには、`cookie` ヘッダーを指定します
- パソコンや社内ネットワークへのログインに使うユーザー名とパスワードが、サーバーに送信されることはありません

## `fetch()` との違い

- `Origin` ヘッダーは、指定しない限り送信しません
- レスポンスはキャッシュしません。`cache`、`credentials`、`mode`、`integrity`、`keepalive` の指定は無視されます
- レスポンスを待つ時間に制限はありません。制限するには `AbortSignal.timeout()` を使います
- `host`、`content-length`、`accept-encoding` などのヘッダーは OS が設定し、指定した値は無視されます。ヘッダーの値に使えるのは ASCII 文字だけです
- 別のオリジンにリダイレクトされた場合、`authorization` と `cookie` は、ブラウザと同じようにリダイレクト先には送信されません。`x-api-key` のような独自のヘッダーは、リダイレクト先にも送信されます
- OS が信頼していない証明書を使うサーバーとは通信できません。この確認を無効にする設定はありません。ユーザーや会社が OS に追加した証明書は使えます
- OS のプロキシ設定に従います
- macOS では、`statusText` が空になり、複数の `set-cookie` ヘッダーが 1 つにまとまります。また、レスポンスの `content-type` がない場合や `text/plain` の場合は、最初の少量のデータを、続きが届くまで読み取れないことがあります
- 1 つのウィンドウで同時に実行できるリクエストは、1000 件までです。超えた分は `TypeError` で失敗します。Linux では、1 つのサーバーへの同時接続は 32 本までです

## WebSocket

WebSocket は CORS の対象ではないため、`appFetch()` のような仕組みがなくても、ページの `new WebSocket()` で、[`connect`](connect.md) に指定したサーバーに接続できます。サーバーには `Origin: app://localhost`（Windows では `http://app.localhost`）が送信されます。サーバーがこのオリジンを拒否する場合や、独自のヘッダーが必要な場合は、自分のサーバーで中継してください。
