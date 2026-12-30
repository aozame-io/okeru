# ログイン

メールアドレスとパスワードでログインする場合は、[サーバーに送って](server.md#ログイン)、返ってきたトークンを保存します。このページでは、Google、Apple、GitHub、会社のアカウントなど、ほかのサービスのアカウントでログインする方法を説明します。

これらのサービスではサービス側のページでログインしますが、アプリの WebView での表示を拒否するサービスが多くあります。`signInAt()` は、そのページを端末のブラウザで開き、アプリの上に表示します。すでにブラウザでログインしていれば、そのまま使えます。ログインが終わるとリンクでアプリに戻り、`signInAt()` はそのリンクを返します。

```ts
import { signInAt } from '@okeru/mobile/page';

const link = await signInAt('https://login.example.com/authorize?…', 'io.example.app://signed-in');
```

- 1 つ目の引数は、サービスのログインページの URL です
- 2 つ目の引数は、アプリに戻るリンクの先頭部分です。アプリの `id` を小文字で書き、`://` と好きな文字列を続けます。アプリ側の設定は必要ありません
- `link` は、`io.example.app://signed-in?code=…` のようなリンク全体です。ユーザーが途中でページを閉じた場合は `undefined` です

iPhone では、そのサイトをログインに使ってよいかを、最初にユーザーに確認します。

## 自分のサーバーを使う

Google は、Android ではこの形のリンクを[受け付けません](https://developers.google.com/identity/protocols/oauth2/native-app)。また、多くのサービスは、アプリに入れてはいけないシークレットを必要とします。そのため、サービスからいったん自分のサーバーに戻し、サーバーからアプリに戻してください。この方法はどのサービスでも使え、Web サイトのログインとも共通にできます。

```ts
// src/signIn.ts
import { signInAt } from '@okeru/mobile/page';

const SERVER = 'https://api.example.com';

const textOf = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

export async function signIn(): Promise<boolean> {
  const verifier = textOf(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = textOf(new Uint8Array(hash));

  const link = await signInAt(
    `${SERVER}/google?challenge=${challenge}`,
    'io.example.app://signed-in',
  );
  // The person closed it, or the service refused
  const code = link === undefined ? null : new URL(link).searchParams.get('code');
  if (code === null) return false;

  const answer = await fetch(`${SERVER}/api/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, verifier }),
  });
  if (!answer.ok) return false;
  const { token } = await answer.json();
  localStorage.setItem('token', token);
  return true;
}
```

Google との通信は、サーバーが行います。Google の設定では、クライアントの種類に「ウェブ アプリケーション」を選び、リダイレクト先に `https://api.example.com/google/back` を登録します。

```ts
// server.ts
import { Hono } from 'hono';

const BACK = 'https://api.example.com/google/back';
const { GOOGLE_ID = '', GOOGLE_SECRET = '' } = process.env;
// In a real server: in its database, and only for a few minutes
const begun = new Map<string, string>();
const signedIn = new Map<string, { challenge: string; idToken: string }>();

export const app = new Hono();

app.get('/google', (c) => {
  const state = crypto.randomUUID();
  begun.set(state, c.req.query('challenge') ?? '');
  const address = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  address.search = new URLSearchParams({
    client_id: GOOGLE_ID,
    redirect_uri: BACK,
    response_type: 'code',
    scope: 'openid email',
    state,
  }).toString();
  return c.redirect(address.href);
});

app.get('/google/back', async (c) => {
  const state = c.req.query('state') ?? '';
  const code = c.req.query('code');
  const challenge = begun.get(state);
  begun.delete(state);
  if (challenge === undefined || code === undefined)
    return c.redirect('io.example.app://signed-in');
  const answer = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: GOOGLE_ID,
      client_secret: GOOGLE_SECRET,
      redirect_uri: BACK,
      code,
    }),
  });
  if (!answer.ok) return c.redirect('io.example.app://signed-in');
  const { id_token: idToken } = await answer.json();
  const own = crypto.randomUUID();
  signedIn.set(own, { challenge, idToken });
  return c.redirect(`io.example.app://signed-in?code=${own}`);
});

app.post('/api/token', async (c) => {
  const { code, verifier } = await c.req.json<{ code: string; verifier: string }>();
  const one = signedIn.get(code);
  signedIn.delete(code);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  if (one?.challenge !== Buffer.from(hash).toString('base64url')) return c.text('', 401);
  // Who it is stands in `one.idToken`. Give a token of your own for that person
  return c.json({ token: 'your own token' });
});
```

`/api/token` でも、サーバーのほかの API と同じように、[アプリからの通信を許可](server.md#アプリからの通信を許可する)してください。

- **クライアントシークレットは、絶対にアプリに入れないでください。** アプリを持っている人なら、誰でも読み取れます
- `challenge` と `verifier` は対になっています（PKCE）。一部の Android 端末では、ほかのアプリがリンクを受け取るおそれがありますが、`verifier` がなければ、リンクに含まれるコードは使えません
- 上の例のように、`state` をサーバーで照合してください。照合しないと、悪意のある Web サイトが、ユーザーを別のアカウントでログインさせられます

## サーバーを使わない

アプリのリンクを受け付け、シークレットを必要としないサービスもあります。クライアントの種類は「ネイティブ」や「パブリック」と呼ばれます。その場合は、`signInAt()` でサービスの URL を直接開きます。`redirect_uri` に `io.example.app://signed-in` を指定し、`state` と `code_challenge` も自分で作って渡してください。`fetch()` でトークンを取得できるのは、サービスが[アプリのオリジン](in-the-app.md#ページのオリジン)を許可している場合だけです。

## ブラウザで開いた場合

`signInAt()` を使えるのは、アプリの中だけです。同じページを Web サイトとしても公開する場合、ブラウザではこれまでどおりサービスのページに移動してください。どちらで開いているかは、`appSystem()` で[調べられます](in-the-app.md#アプリで開いているかを調べる)。

[`dev`](developing.md) でも使えます。戻るリンクは完成したアプリと同じなので、サービスに追加で登録する必要はありません。1 台の Android 端末に両方のアプリが入っていると、古いブラウザでは、どちらで開くかを聞かれることがあります。

## 動作確認の範囲

iPhone と iPad のシミュレーター、Android のエミュレーターで、サービスの代わりの小さなサーバーを使い、リンクでアプリに戻ることを確認しています。Android では、途中でページを閉じた場合も確認しています。**まだ確認していないもの:** 本物のサービス、実機、iPhone が最初に表示する確認の画面。
