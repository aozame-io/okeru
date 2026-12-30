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

引数は `fetch()` と同じで、`Response` を返します。ブラウザでは、通常の `fetch()` として動作します。自分のサーバーとだけ通信する場合は、[サーバー側で CORS を許可](faq.md#サーバーがアプリからのリクエストを拒否します)し、`fetch()` を使ってください。その場合、次の設定は不要です。

## 接続先を指定する

通信できるのは、アプリの作成時に指定した接続先だけです。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    fetch: ['https://api.example.com', 'https://*.example.org'],
  },
});
```

コマンドラインでも指定できます。複数ある場合は、`--fetch` を繰り返します。

```sh
bunx @okeru/webview dist --id io.example.app --fetch https://api.example.com
```

| 指定する値                     | 通信できる相手                                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `https://api.example.com`      | このサーバーの標準のポート                                                                                                                        |
| `https://api.example.com:8443` | このサーバーの指定したポート。`:*` と書くと、すべてのポート                                                                                       |
| `https://*.example.com`        | `example.com` のすべてのサブドメイン。`example.com` 自体は含まない                                                                                |
| `https://*`                    | インターネット上のすべてのサーバーの標準のポート                                                                                                  |
| `http://localhost:11434`       | 同じパソコンで動いているプログラム（ローカルの言語モデルなど）                                                                                    |
| `local`                        | 同じパソコンと、同じネットワークにある機器。すべてのポートと、`http`、`https` の両方                                                              |
| `http://*`                     | インターネット上のすべてのサーバーの標準のポート。`http` だけで、`https` は含まない。ローカルの機器につながる場合があるため、`local` の指定も必要 |

- パスは指定できません。サーバーのすべてのパスが対象になります
- `*` を使った指定では、同じパソコンや、家庭や社内のネットワークにある機器とは通信できません。`localhost` や `192.168.1.1` のほか、プライベート IP アドレスに解決されるホスト名も対象です。通信するには、そのホスト名や IP アドレスを `*` なしで指定するか、`local` を追加してください
- リダイレクト先も、指定した接続先に含まれている必要があります
- 指定していない接続先との通信は `NotAllowedError` で失敗し、エラーメッセージに接続先が表示されます

接続先は、必要なものだけに絞ってください。アプリのページに悪意のあるコードが入り込んだ場合、そのコードも `appFetch()` を使えます。Content Security Policy では防げません。`https://*` を指定していると、ページが読み取れる情報を任意のサーバーに送信されるおそれがあります。`local` を指定していると、ルーターなど、パスワードなしで使える機器も操作されるおそれがあります。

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

ページが読み取りを止めている間、ウィンドウが先に受信するのは約 1 MB までで、サーバーは送信を待ちます。そのため、大きなファイルを受信してもメモリーはあまり使いません。途中でやめるには、`signal` を中止するか、`reader.cancel()` を呼び出します。

## データを作りながら送信する

`body` には `ReadableStream` を渡せます。データを追加するたびに送信し、前のデータをサーバーが受け取ってから、次の `pull` を呼び出します。次の例では、大きなファイルを送信しながら進み具合を表示します。

```ts
import { appFetch } from '@okeru/webview/page';

export async function upload(file: File, show: (part: number) => void, signal: AbortSignal) {
  const reader = file.stream().getReader();
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      controller.enqueue(value);
      sent += value.byteLength;
      show(sent / file.size);
    },
    cancel: (reason) => reader.cancel(reason),
  });
  const answer = await appFetch('https://api.example.com/files', { method: 'POST', body, signal });
  if (!answer.ok) throw new Error(`the server said ${answer.status}`);
}
```

- ストリームに追加できるのは `Uint8Array` だけです。文字列を送信するには、`.pipeThrough(new TextEncoderStream())` で変換します
- レスポンスを受け取れるのは、すべて送信し終えてからです。送受信を交互に続けるには、WebSocket を使ってください
- 全体のサイズは、サーバーに事前に伝わりません。クラウドストレージなど、サイズが必要なサーバーには、ストリームではなく `File` をそのまま渡してください
- ストリームは 1 回しか読み取れません。サーバーが同じデータを別の URL に送り直すよう求めた場合（307 と 308 のリダイレクト）は、`TypeError` で失敗します
- ブラウザで開いた場合は通常の `fetch()` として動作するため、多くのブラウザではストリームを送信できません。Web サイトとしても公開するアプリでは、ブラウザ側では `File` をそのまま渡してください
- 数バイトずつ追加すると、送信に時間がかかります。1 MB までは、まとめて追加するほど速くなります

自分でストリームを作らなくても、`File`、`Blob`、ファイルを含む `FormData` は少しずつ送信するため、メモリーはあまり使いません。Windows でストリームや `FormData` を送信すると、WebView2 が送信済みのデータを数百 MB ほど一時的に保持することがありますが、データが大きくなってもそれ以上は増えません。ただし、`Request` を渡した場合は、本文をすべて読み込んでから送信します。大きなデータは、上の例のように 2 番目の引数の `body` に渡してください。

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

WebSocket は CORS の対象ではないため、`appFetch()` のような仕組みがなくても、ページの `new WebSocket()` でほかのサーバーに接続できます。サーバーには `Origin: app://localhost`（Windows では `http://app.localhost`）が送信されます。サーバーがこのオリジンを拒否する場合や、独自のヘッダーが必要な場合は、自分のサーバーで中継してください。
