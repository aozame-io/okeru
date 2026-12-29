# リンクからアプリを開く

ブラウザやメール、チャットにある `notes://item/3` のようなリンクから、アプリの目的の画面を直接開けます。オプションの指定は不要で、マニフェストに書くだけです。

```json
{
  "name": "Notes",
  "protocol_handlers": [{ "protocol": "web+notes", "url": "/open?link=%s" }]
}
```

`url` には開くページを指定します。`%s` は、リンク全体に置き換わります。Chrome や Edge でインストールした Web アプリでも、同じ設定が使われます。

- `web+notes` は、ウィンドウでも Chrome や Edge でも使えます。`web+` のあとに使える文字は a から z だけです
- `notes` は、ウィンドウでだけ使えます。`web+` で始まらない名前は、ブラウザでは無視されます
- `http`、`mailto`、`file` のように、すでに広く使われている名前は登録できません。アプリの作成時にメッセージを表示し、その設定を除外します

## ページでリンクを読み取る

```ts
export function itemIn(link: string | null): number | undefined {
  const [, item] = /^web\+notes:\/\/item\/(\d{1,9})$/.exec(link ?? '') ?? [];
  return item === undefined ? undefined : Number(item);
}

const item = itemIn(new URLSearchParams(location.search).get('link'));
if (item !== undefined) document.title = `Note ${String(item)}`;
```

**このリンクは、どの Web サイトからでも送れます。** 上の例のように、想定した形式のリンクだけを受け付けてください。リンクで行うのは画面の表示までにし、削除や送信、購入の前には、必ずユーザーに確認してください。

## 同じウィンドウで開く

通常は、リンクやファイルを開くたびに新しいウィンドウが開きます。1 つのウィンドウだけで使うアプリでは、マニフェストに次のように指定します。

```json
{
  "name": "Notes",
  "launch_handler": { "client_mode": "focus-existing" }
}
```

最後に使ったウィンドウが前面に表示されます。ページは再読み込みされず、リンクやファイルは `launchQueue` で受け取ります。

```ts
type Launch = { targetURL?: string; files: readonly FileSystemFileHandle[] };
// TypeScript does not know it yet
declare const launchQueue: { setConsumer(consumer: (launch: Launch) => void): void } | undefined;

if (typeof launchQueue !== 'undefined') {
  launchQueue.setConsumer(({ targetURL, files }) => {
    if (targetURL !== undefined) console.log(new URL(targetURL).searchParams.get('link'));
    files.forEach((file) => console.log(file.name));
  });
}
```

`launchQueue` に登録できる関数は 1 つだけです。`@okeru/pwa` の `onReceived()` も `launchQueue` を使い、ファイルだけを渡します。どちらか一方を使ってください。`navigate-existing` には対応していないため、指定しても新しいウィンドウで開きます。

## 動作を確認する

リンクが OS に登録されるのは、アプリを[インストール](installer.md)したときです。インストールする前に確認するには、リンクを指定してアプリを起動します。

```sh
bunx @okeru/webview dist --id io.example.app
native/notes --link "web+notes://item/3"
```

macOS では、リンクを OS がアプリに渡すため、この方法は使えません。アプリを一度開いてから、リンクを開いてください。

```sh
open native/Notes.app
open "web+notes://item/3"
```

Windows と Linux では、アプリをアンインストールすると、リンクの登録も削除されます。Windows で、あとから別のアプリが同じリンクを登録していた場合、その登録は残ります。複数のアプリが同じリンクに対応している場合、どのアプリで開くかは、OS の設定かユーザーの選択で決まります。
