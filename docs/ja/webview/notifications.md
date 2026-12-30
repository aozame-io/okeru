# 通知

`notify()` で、OS の通知を表示します。ブラウザでも同じ関数が動くので、1 つのページをウィンドウとブラウザの両方で使えます。

```ts
import { notify } from '@okeru/webview/page';

await notify({
  title: 'Your video is ready',
  body: 'It took 3 minutes',
  image: '/preview.png',
  open: '/videos',
  buttons: [{ title: 'Show the log', open: '/log' }],
});
```

アプリの作成時に権限を指定します。

```sh
bunx @okeru/webview dist --id io.example.app --allow notifications
```

通知を押すと、`open` のページが開きます。そのページを表示しているウィンドウがあれば最前面に表示し、なければ新しいウィンドウで開きます。[`"client_mode": "focus-existing"`](links.md) を指定したアプリでは、新しいウィンドウは開かず、`launchQueue` に URL が渡されます。

`notify()` は、表示すると `'on'` を、ユーザーがアプリの通知をオフにしている場合は `'refused'` を返します。macOS では、最初の通知のときにユーザーに許可を求めます。あとから許可できるように、[OS の設定画面を開く](permissions.md#os-の設定画面を開く)ボタンを用意してください。

## 指定できる項目

必須なのは `title` だけです。

| 項目      | 説明                                                                                                                                                  |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`   | タイトル                                                                                                                                              |
| `body`    | 本文                                                                                                                                                  |
| `open`    | 通知を押したときに開く、アプリのページ。省略すると、アプリを最前面に表示する                                                                          |
| `icon`    | 本文の横に表示する小さい画像                                                                                                                          |
| `image`   | 大きい画像。macOS と Linux では画像を 1 つだけ表示する。`image` があれば `image`、なければ `icon` を使う                                              |
| `badge`   | [アプリのアイコンに付ける数字](window-and-icon.md#アイコンの数字と進み具合)。`0` で消える。`--allow badge` も必要                                     |
| `tag`     | 同じ `tag` の通知が前にあれば、置き換える                                                                                                             |
| `silent`  | 音を鳴らさない                                                                                                                                        |
| `buttons` | 通知に付けるボタン。`{ title, open }` を 2 つまで。macOS では通知にマウスポインターを重ねると表示される。Linux では表示されないデスクトップ環境もある |
| `at`      | 通知を表示する[日時](#日時を指定する)。`Date` で指定する                                                                                              |

画像には、ページで表示できる形式をすべて使えます。ほかのサイトの画像を使うには、そのサイトが [CORS で読み取りを許可している](https://developer.mozilla.org/ja/docs/Web/HTML/How_to/CORS_enabled_image)必要があります。画像を読み込めない場合は、画像なしで通知を表示します。

## 日時を指定する

```ts
import { closeNotice, notify } from '@okeru/webview/page';

const at = new Date(Date.now() + 25 * 60 * 1000);
await notify({ title: 'Take a break', tag: 'break', at });

// It is not needed any more
await closeNotice('break');
```

`closeNotice()` に `tag` を渡すと、予約した通知を取り消せます。すでに表示されている通知も消せます。ブラウザには通知を予約する機能がありません。ブラウザで未来の日時を指定すると、`notify()` は何も表示せず `'unsupported'` を返します。

## アプリが終了しているとき

| アプリの終了後の動作       | macOS                        | Windows                      | Linux        |
| -------------------------- | ---------------------------- | ---------------------------- | ------------ |
| `at` で予約した通知        | 表示される                   | 表示される                   | 表示されない |
| 表示済みの通知を押したとき | アプリが起動し、ページを開く | アプリが起動し、ページを開く | 何も起きない |

Linux で予約した通知を表示するには、指定した日時までアプリが動作している必要があります。ウィンドウを閉じたあとも、[トレイで動作を続ける](closing.md)ように設定できます。

## サーバーから通知する

ブラウザとウィンドウには、同じサーバーから送信できます。サーバーは [`createPush()`](../pwa/notifications.md#3-サーバーを用意する) で作り、ページではそのサーバーの URL を指定します。

```ts
import { renewPush, startPush, stopPush } from '@okeru/webview/page';

const headers = { authorization: 'Bearer …' };
const server = 'https://app.example.com/okeru-push';

// A press on a button
await startPush({ server, headers });

// Whenever the app opens: it goes on listening, if notifications are on
await renewPush({ headers });

// Before the person signs out
await stopPush();
```

ウィンドウは [`appFetch()`](fetch.md) と同じ方法でサーバーと通信します。そのため、アプリの作成時に接続先も指定します。

```sh
bunx @okeru/webview dist --id io.example.app --allow notifications --connect https://app.example.com
```

- **どの OS でも、ウィンドウにはプッシュサービスからの通知は届きません。** ウィンドウではサービスワーカーが動作せず、macOS の WebView は [Web Push にも対応していない](https://developer.apple.com/forums/thread/760767)ためです。代わりに、アプリが動作している間、アプリからサーバーに問い合わせ続けます。アプリが終了している間は届かず、その間に送信した通知は、次にアプリを開いたときに表示されます。それでは遅い場合は、[トレイで動作を続ける](closing.md)か、[ログイン時に起動する](login.md)ように設定してください
- ウィンドウがまだ受け取っていない通知は、サーバーのメモリーに保存されます。サーバーが頻繁に再起動する場合や、Cloudflare Workers や Vercel のように複数のプロセスで動く場合は、[データベースに保存](../pwa/notifications.md#ウィンドウ宛ての通知の保存先)してください
- `headers` はすべてのリクエストに付きます。Cookie は送信されないため、サーバーでのユーザーの確認には、この `headers` を使ってください。`headers` は保存されないので、`renewPush()` にも毎回渡してください
- `open` には、アプリの中のページのパスを指定します。通知の画像は、アプリがサーバーから取得します
- `@okeru/pwa/vite` のプラグイン `okeru()` を使っていれば、[`okeru-webview dev`](developing.md) で開いたウィンドウでは、サーバーを用意せずに `startPush()` を試せます。送信には `bunx okeru push "Hello"` を使います

## Web 標準の `Notification`

`title`、`body`、`tag`、`silent` を指定して使えます。クリックのイベントはページが受け取るため、ページを開いたままにしておく必要があります。
