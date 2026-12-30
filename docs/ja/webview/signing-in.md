# ログイン

ページは自分のサーバーではなくアプリの中にあるため、サーバーの Cookie はサードパーティーの Cookie として扱われます。Cookie の代わりにトークンを使い、[`setSecret()`](secrets.md) で保存してください。

メールアドレスとパスワードでログインする場合は、`fetch()` でサーバーに送り、返ってきたトークンを保存します。サーバーを [`connect`](connect.md) に指定し、サーバー側でも[ページからの通信を許可](faq.md#サーバーがアプリからのリクエストを拒否します)してください。

## Google、GitHub、会社のアカウントでのログイン

これらのサービスでは、サービス側のページでログインします（OAuth）。`signInAt()` は、そのページをユーザーのブラウザで開きます。すでにログインしていれば、そのまま使えます。ログインが終わるとリンクからアプリに戻り、`signInAt()` はそのリンクを返します。

1. アプリが、サービスの URL をブラウザで開く
2. ユーザーがブラウザでログインする
3. サービスがブラウザを `notes://signed-in?code=…` に移動させ、[そのリンクからアプリが開く](links.md)
4. アプリが手前に表示され、コードをトークンと交換する

リンクの先頭部分をマニフェストに書きます。

```json
{
  "name": "Notes",
  "protocol_handlers": [{ "protocol": "notes", "url": "/?link=%s" }]
}
```

通信先と、トークンの保存に必要な権限を指定します。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    id: 'io.example.notes',
    connect: ['https://login.example.com'],
    allow: { secrets: '' },
  },
});
```

ページには次のコードを書きます。

```ts
import { appFetch, setSecret, signInAt } from '@okeru/webview/page';

const SERVER = 'https://login.example.com';
const CLIENT = 'notes-desktop';
const BACK = 'notes://signed-in';

const textOf = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const random = (): string => textOf(crypto.getRandomValues(new Uint8Array(32)));

export async function signIn(): Promise<boolean> {
  const [state, verifier] = [random(), random()];
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const address = new URL('/authorize', SERVER);
  address.search = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT,
    redirect_uri: BACK,
    state,
    code_challenge: textOf(new Uint8Array(hash)),
    code_challenge_method: 'S256',
  }).toString();

  const link = await signInAt(address.href, BACK);
  // The person has begun anew
  if (link === undefined) return false;
  const said = new URL(link).searchParams;
  const code = said.get('code');
  // Any website can open such a link. Only the one that this app has asked for counts
  if (code === null || said.get('state') !== state) return false;

  const answer = await appFetch(`${SERVER}/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: CLIENT,
      redirect_uri: BACK,
      code,
      code_verifier: verifier,
    }),
  });
  if (!answer.ok) throw new Error(`signing in did not work: ${answer.status}`);
  const { refresh_token: token } = await answer.json();
  await setSecret('token', token);
  return true;
}
```

`signIn()` は、ボタンから呼び出してください。ユーザーがブラウザでページを閉じても、アプリには通知されません。もう一度押せるように、ボタンは有効なままにしてください。`signInAt()` をもう一度呼び出すと、前の呼び出しは `undefined` を返します。

`SERVER`、2 つのパス、`CLIENT` は、使うサービスの情報に置き換えます。サービスの設定画面では、リダイレクト先に `notes://signed-in` を登録します。Google の Web サイト用のクライアントのように、`https` の URL しか登録できない場合は、自分のサーバーから `notes://…` に移動させてください。[サーバーのコードの例](../mobile/signing-in.md#自分のサーバーを使う)は、`@okeru/mobile` と共通です。`signInAt()` の使い方も同じです。

- **クライアントシークレットは、絶対にアプリに入れないでください。** アプリを持っている人なら、誰でも読み取れます。`code_challenge`（PKCE）を使えば、シークレットは不要です。シークレットが必須のサービスでは、自分のサーバーでトークンを取得してください
- 上の例のように、`state` を必ず比較してください。比較しないと、悪意のある Web サイトが、ユーザーを別のアカウントでログインさせることができます
- 同じリンクを、別のアプリも登録できます。PKCE を使えば、別のアプリがコードを受け取っても、トークンとは交換できません
- サービスのログインページを、`<iframe>` や[アプリのウィンドウ](connect.md#ほかのサイトをアプリのウィンドウで開く)に表示しないでください。拒否するサービスが多く、そこから自分のページに戻る手段もありません

## 動作を確認する

リンクは、ログインを待っているページだけに届きます。待っている間にアプリを終了した場合は、[ほかのリンク](links.md)と同じように、マニフェストに書いたページが開きます。

OS がリンクを認識するのは、アプリを[インストール](installer.md)したあとです。`dev` では確認できません。作成したアプリにリンクを直接渡して起動する方法は、[リンクからアプリを開く](links.md#動作を確認する)を参照してください。

実際のサービスを使った確認は、まだ行っていません。

## ログアウト

サーバー側でトークンを無効にし、`setSecret('token', null)` を呼び出し、`localStorage` と IndexedDB から個人のデータを削除してください。アプリを削除しても、[これらのデータは残ります](storage.md#データが残る場合と失われる場合)。
