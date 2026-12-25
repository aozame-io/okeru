# 共有とファイル

インストールしたアプリは、端末の共有メニューに出したり、ファイルを開いたりできます。

これができるのは Chromium のブラウザです。共有は Android とパソコン、ファイルはパソコンで使えます。Safari と Firefox ではアプリが候補に出ず、何も起きません。実機の共有メニューと、パソコンでファイルから開くことは、まだ確かめていません。試験では、ブラウザが送るのと同じ形のものを送っています。

## manifest に書く

これで `manifest.webmanifest` の全体です。`params` の中の名前は自由に決められます。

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

`/share` と `/open` は、アプリのページです。どちらも用意するか、1 ページのアプリの中で開けるようにしてください。

## 画面で受け取る

```ts
import { onReceived } from '@okeru/okeru';

onReceived(async ({ how, title, text, url, files }) => {
  const names = files.map(({ name }) => name).join(', ');
  localStorage.setItem('last', `${how}: ${title} ${text} ${url} ${names}`);
});
```

React では `useEffect(() => onReceived(…), [])` です。

- 共有されたものは、渡した関数が終わるまで端末に残ります。つながらなくても受け取れます。**関数がエラーになると、次に開いたときにもう一度届きます**（最長 1 日）。半分だけ保存して 2 重にならないよう、全部保存するか、何も保存しないかのどちらかにしてください
- 保存は関数の中で `await` して待ってください。始めただけのものは待ちません
- `how` は `'shared'` か `'opened'` です
- Android は共有されたアドレスを text に入れるので、`url` は text の中からも探します
- 何が共有されるかは、相手のアプリ次第です。HTML としてではなく、文字として表示してください
- `onReceived()` を呼ばないアプリでは、okeru が無いときと同じように、サーバーに届きます

サンプルの[アルバム](https://github.com/aozame-io/okeru/blob/main/examples/album/src/App.tsx)は、共有された写真をこの形で残しています。

## 開いたファイルに保存する

開いたファイルには、`files` と同じ順の `handles` が付きます。

```ts
import { onReceived } from '@okeru/okeru';

onReceived(async ({ handles }) => {
  const [handle] = handles;
  if (handle === undefined) return;
  const writing = await handle.createWritable();
  await writing.write('the new text');
  await writing.close();
});
```

最初に書き込む前に、ブラウザが本人に確認します。

## 自分のアプリから共有する

これはブラウザの 1 行で済むので、okeru には機能がありません。ボタンを押したときに `navigator.share({ url: location.href })` を呼びます。
