# ファイルの読み書き

ページがアクセスできるのは、ユーザーが選択したファイルやフォルダーと、ユーザーがこのアプリで開いたファイルだけです。フォルダー全体を扱うエディターのようなアプリでは、[パスを指定したファイル操作](disk.md)も使えます。

使用するのは Chrome や Edge と同じ API です。macOS と Linux の WebView はこの API に対応していませんが、okeru が補うため、どの OS でも使えます。

## ファイルを開いて保存する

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

最初の `save()` では保存先を選ぶダイアログを表示し、2 回目以降は同じファイルに書き込みます。ユーザーが「キャンセル」を押すと、これらの関数は `AbortError` で失敗します。エラーを捕捉し、何も処理しないようにしてください。

これらの API は Chrome と Edge でも使えますが、Safari と Firefox は対応していません。Safari や Firefox でも動かすアプリでは、先に `showOpenFilePicker` があるかどうかを確認し、ない場合は `<input type="file">` と `download` 属性の付いたリンクを使ってください。

## フォルダー全体を開く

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

ページから、フォルダー内のすべてのファイルを読み書きできます。

フォルダーのハンドルは、どの OS でも IndexedDB に保存できません。前回のフォルダーを次に開いたときも使うには、[`chooseFolder({ remember: true })`](disk.md#前回のフォルダーを開く) を使ってください。

## アプリで開くファイルを登録する

アプリで開くファイルの種類をマニフェストに指定します。アプリを[インストール](installer.md)すると、ファイルマネージャーで、その種類のファイルを開くアプリの候補として表示されます。

```json
{
  "name": "Notes",
  "file_handlers": [{ "action": "/", "accept": { "text/plain": [".txt"] } }]
}
```

ファイルは 1 つずつ新しいウィンドウで開き、`action` に指定したページを表示します。[同じウィンドウで開く](links.md#同じウィンドウで開く)こともできます。ページは `launchQueue` を通じてファイルを受け取ります。`@okeru/pwa` の `onReceived()` を使うと、ウィンドウでもブラウザでも同じコードで受け取れます。

```ts
import { onReceived } from '@okeru/pwa';

onReceived(async ({ files }) => {
  const [file] = files;
  if (file !== undefined) document.querySelector('textarea')!.value = await file.text();
});
```

`notes ./my-folder` のようにフォルダーを指定してアプリを開いた場合は、`launchQueue` の `files` に `FileSystemDirectoryHandle` が入ります。

```ts
declare const launchQueue: {
  setConsumer(consumer: (launch: { files: FileSystemHandle[] }) => void): void;
};

launchQueue.setConsumer(({ files: [first] }) => {
  if (first?.kind === 'directory') console.log(`the folder ${first.name}`);
});
```

`onReceived()` が扱うのはファイルだけです。`launchQueue` の受け取り先は 1 つしか登録できないため、2 つを同時に使わないでください。

[開いたファイルに上書き保存する](../pwa/sharing.md#開いたファイルに上書き保存する)には、`handles` を使います。

### 最近使ったファイルから開く

`file_handlers` を指定したアプリでは、ユーザーがアプリで開いたり保存したりしたファイルとフォルダーが、アイコンを右クリックしたときのメニューに表示されます。Windows ではタスクバー、macOS では Dock のアイコンです。Linux では、デスクトップの「最近使ったファイル」に入ります。ほかの設定は不要です。選んだファイルは、上と同じ方法でページに渡されます。

アプリ側で一覧を管理する必要はありません。ユーザーは、Windows ではメニューから項目を 1 つずつ削除でき、一覧の表示そのものは OS の設定でオフにできます。ページがフォルダーの中から見つけて開いたファイルは、一覧に入りません。

## 同じファイルを複数のウィンドウで開く

同じファイルを複数のウィンドウで開いたり、同時にほかのアプリで編集したりできます。ページが最後に読み書きしたあとでファイルが変更されていると、`close()` で保存するときに、上書きするかどうかをユーザーに確認します。ユーザーが「キャンセル」を押すと、`close()` は `AbortError` で失敗し、ほかの場所で行われた変更はそのまま残ります。

この確認はウィンドウだけの機能で、Chrome と Edge では確認なしに上書きされます。変更内容を独自の画面で示す場合は、保存する前に `lastModified` を比較してください。

```ts
export async function isChanged(handle: FileSystemFileHandle, opened: File): Promise<boolean> {
  const now = await handle.getFile();
  return now.lastModified !== opened.lastModified;
}
```

`getFile()` を呼び出すと、ページが最新の内容を読み込んだものとして扱われ、ウィンドウでの確認は表示されません。変更されていた場合は、ページ側で確認してください。

## ファイルの右クリックメニュー

エクスプローラーや Finder でファイルを右クリックすると、OS のメニューが出ます。`fileMenu` を書くと、指定した種類のファイルのメニューに、アプリの項目を足せます。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    fileMenu: [{ name: 'Resize with Photos', url: '/resize', files: ['.png', '.jpg'] }],
  },
});
```

`name` は[言語ごとに指定](languages.md)できます。`url` のページは、上と同じように `launchQueue` か `onReceived()` でファイルを受け取ります。ファイルを複数選んだときは、1 つずつ別のウィンドウで開きます。

| OS      | 項目が出る場所                                                                                      |
| ------- | --------------------------------------------------------------------------------------------------- |
| Windows | ファイルの右クリックメニュー。Windows 11 では「その他のオプションを確認」の中（Shift+F10 でも開く） |
| macOS   | ファイルの右クリックメニューの「サービス」または「クイックアクション」                              |
| Linux   | 出ない                                                                                              |

- **アプリを[インストール](installer.md)すると出て**、削除すると消えます。macOS では、アプリを「アプリケーション」フォルダーに入れてください。一度起動するまで出ないことがあります。ユーザーは、キーボードの設定の「サービス」で項目をオフにできます
- **Windows 11** の最初に出るメニューに項目を足せるのは、[パッケージ ID](https://blogs.windows.com/windowsdeveloper/2021/07/19/extending-the-context-menu-and-share-dialog-in-windows-11/) を持つアプリだけです。それには署名した専用のパッケージが必要で、okeru は作りません
- **Linux** には共通の方法がなく、ファイルマネージャーごとに違います。`file_handlers` を書くと、「別のアプリケーションで開く」にアプリが出ます
- ページが受け取るのは、選ばれたファイルだけです。同じフォルダーのほかのファイルは読めません
- 項目は 16 個まで書けます

## 未保存の内容があるときに確認する

```ts
let isSaved = true;
document.querySelector('textarea')!.addEventListener('input', () => {
  isSaved = false;
});
addEventListener('beforeunload', (event) => {
  if (!isSaved) event.preventDefault();
});
```

このコードを追加すると、ウィンドウを閉じる前に確認が表示されます。保存が終わったら、`isSaved` を `true` に戻してください。

ウィンドウにドロップされたファイルや、サーバーへのファイル送信については、[ウィンドウで使える機能](in-the-window.md)を参照してください。
