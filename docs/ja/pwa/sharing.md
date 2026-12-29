# 共有とファイル

インストールしたアプリは、端末の共有メニューに表示したり、ファイルを開くアプリとして登録したりできます。

対応しているのは Chromium 系のブラウザです。共有は Android とデスクトップ、ファイルを開く機能はデスクトップで使えます。Safari と Firefox ではアプリが候補に表示されず、何も起こりません。スマートフォンの実機の共有メニューと、デスクトップのファイルからアプリを開く動作は、まだ確認していません。テストでは、ブラウザが送るものと同じ形式のフォームを送信しています。

## マニフェストに設定する

次の例は、`manifest.webmanifest` の全体です。`params` に書く名前は自由に決められます。

```json
{
  "name": "Notes",
  "share_target": {
    "action": "/share",
    "method": "POST",
    "enctype": "multipart/form-data",
    "params": {
      "title": "title",
      "text": "text",
      "url": "url",
      "files": [{ "name": "files", "accept": ["image/*"] }]
    }
  },
  "file_handlers": [{ "action": "/open", "accept": { "text/markdown": [".md"] } }]
}
```

`/share` と `/open` はアプリのページです。どちらもファイルとして用意するか、シングルページアプリで表示できるようにしてください。

## ページで受け取る

```ts
import { onReceived } from '@okeru/pwa';

onReceived(async ({ how, title, text, url, files }) => {
  const names = files.map(({ name }) => name).join(', ');
  localStorage.setItem('last', `${how}: ${title} ${text} ${url} ${names}`);
});
```

React では `useEffect(() => onReceived(…), [])` と書きます。

- 共有されたデータは、リスナーの処理が終わるまで端末に残ります。オフラインでも受け取れます。**リスナーが例外を投げると、次にアプリを開いたときに同じデータがもう一度渡されます。** 処理できなかったデータを保存しておくのは、最長 1 日です。再実行によって一部のデータが二重に保存されないように、すべて保存するか、何も保存しないかのどちらかにしてください
- 保存の処理は、リスナーの中で `await` を使って完了を待ってください。開始しただけの処理は待ちません
- `how` は `'shared'` または `'opened'` です
- Android は共有された URL を `text` に入れるため、okeru は `text` の中からも `url` を探します
- どのアプリから何が共有されるかは分かりません。受け取った内容は HTML としてではなく、テキストとして表示してください
- `onReceived()` を呼び出していないアプリでは、okeru を使わない場合と同じように、フォームがサーバーに送信されます

サンプルアプリの[アルバム](https://github.com/aozame-io/okeru/blob/main/examples/album/src/App.tsx)では、共有された写真をこの方法で保存しています。

## 開いたファイルに上書き保存する

ファイルから開いた場合は、`files` と同じ順序の `handles` が渡されます。

```ts
import { onReceived } from '@okeru/pwa';

onReceived(async ({ handles }) => {
  const [handle] = handles;
  if (handle === undefined) return;
  const writing = await handle.createWritable();
  await writing.write('the new text');
  await writing.close();
});
```

最初に書き込むときは、ブラウザがユーザーに許可を求めます。

## アプリから共有する

ブラウザの API を 1 行呼び出すだけで済むため、okeru には専用の機能がありません。ボタンが押されたときに `navigator.share({ url: location.href })` を呼び出してください。
