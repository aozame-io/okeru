# サーバーとの通信

ページのファイルはすべてアプリに入っているため、ページから見ると、自分のサーバーも別のサイトになります。サーバーが配信するページとは、次の 3 点が異なります。

## 完全な URL を使う

`fetch('/api/items')` は、アプリの中のファイルを探します。サーバーの URL を指定してください。Vite では、環境変数を 1 つ使うだけで、Web サイトとアプリの両方に対応できます。

```sh
# .env.app
VITE_API=https://api.example.com
```

```ts
// src/api.ts
/// <reference types="vite/client" />

const server: string = import.meta.env['VITE_API'] ?? '';

export const api = (path: string, init?: RequestInit) => fetch(`${server}${path}`, init);
```

アプリ用には、このファイルのモードを指定してビルドします。Web サイト用のビルドは、これまでと同じです。

```sh
bunx vite build --mode app
```

サーバーには `https` が必要です。Android は `http://` への通信を拒否し、iPhone も原則として拒否します。自分のパソコンで動かしているサーバーも同じなので、そのような通信は、まずブラウザで確認してください。

## アプリからの通信を許可する

ページのオリジンは、iPhone と iPad では `app://localhost`、Android では `https://app.localhost` です。サーバーの CORS で両方を許可してください。Hono では次のように書きます。

```ts
// server.ts
import { Hono } from 'hono';
import { cors } from 'hono/cors';

export const app = new Hono();

app.use(
  '/api/*',
  cors({
    origin: ['app://localhost', 'https://app.localhost'],
    allowHeaders: ['authorization', 'content-type'],
  }),
);
```

ほかのサイトからの通信を許可していない外部のサーバーには、ページから直接アクセスできません。自分のサーバーを経由してください。

## ログイン

**サーバーの Cookie は届きません。** アプリからはサードパーティーの Cookie として扱われ、WebView がブロックするためです。サーバーからトークンを受け取り、ヘッダーに入れて送ってください。

```ts
export async function signIn(email: string, password: string): Promise<boolean> {
  const answer = await fetch('https://api.example.com/sign-in', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!answer.ok) return false;
  const { token } = await answer.json();
  localStorage.setItem('token', token);
  return true;
}

export const items = () =>
  fetch('https://api.example.com/items', {
    headers: { authorization: `Bearer ${localStorage.getItem('token') ?? ''}` },
  });
```

- okeru は `localStorage` を暗号化しません。また、ページに不正なスクリプトが入り込むと、読み取られるおそれがあります。トークンには有効期限を設け、ログアウト時にサーバー側で無効にしてください
- **Google や Apple などのアカウントで、リダイレクトを使ってログインする方法には、まだ対応していません。** リンクはブラウザで開き、そこからアプリに戻る手段がないためです。パスワードや、メールで送る確認コードを使ってください。どうしても必要な場合は [Capacitor](https://capacitorjs.com) を使ってください

## オフラインのとき

アプリは開きますが、サーバーからの応答は得られません。最後のレスポンスを `localStorage` や IndexedDB に保存しておき、新しいレスポンスが届くまで表示してください。`@okeru/pwa` の `keep` はサービスワーカーを使うため、アプリでは動きません。
