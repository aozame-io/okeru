# ファイルを開いて保存する

画面から触れるのは、本人が選んだファイルと、一緒に開いたファイルだけです。使うのは Chrome と Edge にある関数です。Mac と Linux の WebView には無いので、窓が用意します。

## 開く、保存する

```ts
// TypeScript does not know these functions yet
declare function showOpenFilePicker(): Promise<FileSystemFileHandle[]>;
declare function showSaveFilePicker(options?: {
  suggestedName?: string;
}): Promise<FileSystemFileHandle>;

let file: FileSystemFileHandle | undefined;

export async function open(): Promise<string> {
  [file] = await showOpenFilePicker();
  const chosen = await file!.getFile();
  return chosen.text();
}

export async function save(text: string): Promise<void> {
  file ??= await showSaveFilePicker({ suggestedName: 'notes.txt' });
  const writing = await file.createWritable();
  await writing.write(text);
  await writing.close();
}
```

1 回目の `save()` は保存する場所を聞き、次からは同じファイルに書きます。本人が「キャンセル」を押すと、関数は `AbortError` で失敗します。受け止めて、何もしないでください。

これらの関数は Chrome と Edge にもありますが、Safari と Firefox にはありません。そこでも動かすアプリなら、先に `showOpenFilePicker` があるかを見て、無ければ `<input type="file">` と、`download` の付いたリンクを使います。

## フォルダーごと開く

```ts
declare function showDirectoryPicker(options?: {
  mode?: 'read' | 'readwrite';
}): Promise<FileSystemDirectoryHandle>;

export async function filesInFolder(): Promise<string[]> {
  const folder = await showDirectoryPicker();
  const names: string[] = [];
  for await (const [name] of folder.entries()) names.push(name);
  return names;
}
```

フォルダーの中のものは、すべて読み書きできます。

## アプリでファイルを開く

どの種類のファイルを開くかを manifest に書きます。アプリを[インストーラーで入れる](installer.md)と、その種類のファイルの「このアプリで開く」に出ます。

```json
{
  "name": "Notes",
  "file_handlers": [{ "action": "/", "accept": { "text/plain": [".txt"] } }]
}
```

画面には `launchQueue` で届きます。`@okeru/pwa` の `onReceived()` がそれを受け取るので、窓でもブラウザでも同じ書き方で済みます。

```ts
import { onReceived } from '@okeru/pwa';

onReceived(async ({ files }) => {
  const [file] = files;
  if (file !== undefined) document.querySelector('textarea')!.value = await file.text();
});
```

[開いたファイルに保存する](../pwa/sharing.md#開いたファイルに保存する)ときは、`handles` を使います。

## 失われる前に確かめる

```ts
let isSaved = true;
document.querySelector('textarea')!.addEventListener('input', () => {
  isSaved = false;
});
addEventListener('beforeunload', (event) => {
  if (!isSaved) event.preventDefault();
});
```

こう書くと、窓は閉じる前に確かめます。書き終わったら、`isSaved` を `true` に戻してください。

窓に落としたファイルと、サーバーへ送るファイルについては、[窓の中で使えるもの](in-the-window.md)にあります。
