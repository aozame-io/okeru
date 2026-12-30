# アプリのテスト

`@okeru/webview/test` を使うと、アプリを実際のウィンドウで開き、テストコードから操作できます。書き方は macOS、Windows、Linux で共通です。どのテストランナーでも使えます。次は、保存ボタンのあるアプリを `bun test` でテストする例です。

```ts
import { expect, test } from 'bun:test';

import { open } from '@okeru/webview/test';

test('a note is kept', async () => {
  await using app = await open({ app: 'native' });
  const page = await app.window();
  await page.fill('input[name=note]', 'milk');
  await page.press('Enter');
  expect(await page.text('li')).toBe('milk');

  app.choose('notes.txt');
  await page.click('#save');
  await page.text('#state', 'saved');
});
```

- `click()`、`fill()`、`text()` は、指定した要素が見つかるまで最長 10 秒待ちます。`text()` は、第 2 引数の文字列が要素のテキストに含まれるまで待ちます。`evaluate()` は、ページの中で関数を実行します
- `app.choose()` では、次の `showOpenFilePicker()`、`showSaveFilePicker()`、`showDirectoryPicker()` でユーザーが選択するファイルやフォルダーを指定します。`page.answer(true)` では、次の `confirm()` への応答を指定します。指定しない場合は「キャンセル」を選んだことになります。表示されたメッセージは `page.said()` で取得できます
- `app.window()` は、まだ取得していない次のウィンドウを、`app.ended` は終了コードを返します
- テストではアプリのコピーを使い、データが何も保存されていない状態から始めます。コピーでは、Content Security Policy をテストに必要な分だけ緩和します。配布するアプリに、テストから操作するための機能が含まれることはありません
- クリックは、マウスではなくページの中で発生させます。そのため、全画面表示のように実際のマウス操作が必要な機能は動作しません。`showDirectoryPicker()` と `<input type="file">` もテストできません
- 同時に操作できるアプリのウィンドウは 5 つまでです
- ディスプレイのない Linux 環境では、テストのコマンドの前に `xvfb-run -a` を付けてください

## MSW でサーバーをモックする

[MSW](https://mswjs.io)（Mock Service Worker）を使うと、ページからのリクエストに、サーバーの代わりにモックのレスポンスを返せます。ウィンドウの中でも、[ブラウザの場合](../pwa/testing.md#msw-でサーバーをモックする)と同じコードがそのまま動きます。ウィンドウの中ではサービスワーカーを使わないため、`mockServiceWorker.js` は不要です。

- `fetch()` と `XMLHttpRequest` をモックできます。[`connect`](connect.md) に書いていない接続先も対象です
- `appFetch()` でほかのサーバーに送るリクエストは、モックできません。ページではなくウィンドウが送信し、MSW を通らないためです。モックしたいリクエストには `fetch()` を使ってください
