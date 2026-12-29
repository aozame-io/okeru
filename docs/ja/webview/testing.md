# アプリの試験をする

`@okeru/webview/test` は、アプリを本物の窓で開いて、試験から動かします。Mac・Windows・Linux で同じ書き方です。どの試験の道具とも使えます。`bun test` ならこうです。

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

- `click()`・`fill()`・`text()` は、指したものが出るまで最長 10 秒待ちます。`text()` は、2 つ目の言葉が入るまでも待ちます。`evaluate()` は、画面の中で関数を動かします
- `app.choose()` は、次の `showOpenFilePicker()` や `showSaveFilePicker()` で本人が選ぶファイルです。`page.answer(true)` は、次の `confirm()` への返事です。書かなければ「キャンセル」になります。何を聞かれたかは `page.said()` で分かります
- `app.window()` は次の窓、`app.ended` は終わったときの番号です
- 試験にはアプリの写しを使い、何も保存していない状態から始めます。配るアプリに、試験のための入り口はありません
- クリックはマウスではなく、画面の中から起こします。全画面のように本物のクリックが要るものと、`showDirectoryPicker()`、`<input type="file">` は試せません。Content Security Policy は、写しの中だけ、試験に要る分をゆるめます
- 同時に使えるアプリの窓は 5 つまでです
- 画面の無い Linux では、試験のコマンドの前に `xvfb-run -a` を付けます
