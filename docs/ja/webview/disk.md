# パスを指定したファイル操作

エディターやファイル管理ツールのように、フォルダー全体を扱うアプリを作るための機能です。パスを指定して、一覧の取得、読み書き、移動、削除、変更の監視ができます。

ユーザーが選択したファイルを開いて保存するだけのアプリには必要ありません。その場合は[ファイルの読み書き](files.md)を参照してください。

## 有効にする

この機能は、`files` を指定して作成したアプリでだけ使えます。

```sh
bunx @okeru/webview dist --id io.example.app --allow "files=To edit the files in your folders"
```

`=` のあとの文は、アプリが「書類」や「ダウンロード」などのフォルダーに初めてアクセスするときに、macOS が表示します。

ページでは、`@okeru/webview/files` の関数を使います。

```ts
import { chooseFolder, listFolder, readText, writeFile } from '@okeru/webview/files';

const folder = await chooseFolder();
if (folder !== undefined) {
  const entries = await listFolder(folder, { deep: true, skip: ['.git', 'node_modules'] });
  const file = entries.find(({ kind, name }) => kind === 'file' && name.endsWith('.md'));
  if (file !== undefined) {
    const text = await readText(file.path);
    await writeFile(file.path, text.trimEnd() + '\n');
  }
}
```

すべての関数は [API](api/files.md) にまとめています。ブラウザには同じ機能がないため、ブラウザで呼び出すと `NotSupportedError` で失敗します。

## アクセスできる範囲

`files` を指定しただけのアプリがアクセスできるのは、次の 2 つです。

- ユーザーが選択したファイルやフォルダー。フォルダーの場合は、その中のすべて
- アプリ専用のフォルダー。パスは `placeOf('data')` で取得できます

それ以外の場所にアクセスすると、`NotAllowedError` で失敗します。

ユーザーに選択してもらわずに使うフォルダーは、読み取り用と書き込み用に分けて指定します。書き込み用に指定したフォルダーは、読み取りもできます。

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    allow: { files: 'To edit the files in your folders' },
    files: { read: ['pictures'], write: ['documents/Notes'] },
  },
});
```

コマンドラインでは `--read pictures --write documents/Notes` と指定します。指定できるのは次の値です。

| 値                                                                                         | 範囲                                                |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `desktop`、`documents`、`downloads`、`home`、`music`、`pictures`、`temp`、`videos`、`data` | OS ごとに決まっているフォルダー                     |
| `documents/Notes` など                                                                     | そのフォルダーの中のサブフォルダー                  |
| `/srv/shared`、`D:\shared` など                                                            | 絶対パスのフォルダー                                |
| `all`                                                                                      | すべての場所。配列にせず `read: 'all'` のように書く |

どの値を指定しても、OS がユーザーのアカウントに許可していない場所にはアクセスできません。

## 注意: ページの脆弱性の影響が大きくなる

この機能を使うアプリでは、ページに悪意のあるコードが入り込むと、アクセスできる範囲のファイルをすべて読み取られ、書き換えられるおそれがあります。`all` を指定した場合は、パソコンにあるほとんどのファイルが対象です。`write` に `all` や `home` を指定した場合は、OS が自動で起動するプログラムなども書き換えられるため、任意のプログラムの実行を許可するのと変わりません。必要なフォルダーだけを指定してください。

okeru は、次の方法で範囲の外へのアクセスを防ぎます。

- 呼び出せるのは、アプリに同梱したページだけです。ほかのサイトや iframe からは呼び出せません
- `..` を含むパスは使えません。シンボリックリンクは、リンク先が範囲の中にある場合だけたどります
- アプリ自身のファイルと、アプリの設定やサイトデータの保存先には、`all` を指定しても書き込めません

次のことは防げません。

- 範囲の中のファイルへの、意図しない読み書き。外部から受け取った HTML をそのまま表示しない、スクリプトの読み込み元を [CSP](https://developer.mozilla.org/ja/docs/Web/HTTP/Guides/CSP) で制限するなど、Web アプリとしての対策が必要です
- 任意のコマンドを実行できるアプリからのアクセス。コマンドは、ここで指定した範囲に関係なくファイルを読み書きできます

## 前回のフォルダーを開く

```ts
import { chooseFolder, infoOf, remembered } from '@okeru/webview/files';

export async function openLast(): Promise<string | undefined> {
  const [last] = await remembered();
  if (last !== undefined && (await infoOf(last)) !== undefined) return last;
  return chooseFolder({ remember: true });
}
```

`remember` を指定して選択したフォルダーには、次にアプリを開いたときもアクセスできます。`remembered()` は、最後に選択したものから順に返します。アクセスできないようにするには、`forget(path)` を呼び出します。

## 変更を監視する

```ts
import { watchFolder } from '@okeru/webview/files';

export function watch(folder: string, reload: () => void): Promise<() => void> {
  return watchFolder(
    folder,
    ({ changes, isLost }) => {
      if (isLost) reload();
      else for (const { path, kind } of changes) console.log(kind, path);
    },
    { skip: ['.git', 'node_modules'] },
  );
}
```

サブフォルダーも監視します。短い間に続いた変更は、1 回にまとめて通知します。戻り値の関数を呼び出すと、監視を終了します。

- `kind` は `made`（作成）、`changed`（変更）、`gone`（削除）のいずれかです。名前の変更は、`gone` と `made` の 2 つになります
- 一度に多くの変更があると、`isLost` が `true` になり、`changes` は空になります。一覧を取得し直してください
- Linux では、監視できるフォルダーの数に OS の上限があります。`skip` で不要なフォルダーを除いてください。上限を超えると、`watchFolder()` が失敗します
- ネットワーク上のフォルダーでは、ほかのパソコンで行った変更が通知されないことがあります

## 少しずつ書き込む

`writeFile()` に `ReadableStream` を渡すと、届いたデータから順に書き込みます。メモリーに収まらない大きさのファイルも書き込めます。ストリームには、文字列、バイト列、`Blob` を流せます。

```ts
import { streamFile, writeFile } from '@okeru/webview/files';

export async function pack(path: string): Promise<void> {
  const small = streamFile(path).pipeThrough(new CompressionStream('gzip'));
  await writeFile(`${path}.gz`, small);
}
```

[`appFetch()`](fetch.md) のレスポンスの `body` も `ReadableStream` なので、ダウンロードしながら保存できます。

`append` を指定しない場合、ファイルの内容は、すべて書き終えたときに置き換わります。ストリームが途中で失敗した場合や、ページを閉じたり再読み込みしたりした場合は、元のファイルは変わらず、書きかけのファイルも残りません。アプリが強制終了された場合と、書き込み中にフォルダーを移動した場合だけ、`.okeru-….part` のような名前のファイルが残ることがあります。

## 安全に保存する

`writeFile()` は、内容を別のファイルに書き込んでから置き換えます。途中で失敗しても、元のファイルは変わりません。ただし、`append` を指定した場合は、元のファイルの末尾に直接書き込みます。このとき、ストリームが途中で失敗すると、それまでに届いた分はファイルに残ります。

ほかのアプリが変更したファイルを上書きしないようにするには、読み込んだときの更新日時を `unlessChangedSince` に渡します。そのあとにファイルが変更されていると、書き込まずに `VersionError` で失敗します。

```ts
import { infoOf, readText, writeFile } from '@okeru/webview/files';

let modified = 0;

export async function open(path: string): Promise<string> {
  modified = (await infoOf(path))?.modified ?? 0;
  return readText(path);
}

export async function save(path: string, text: string): Promise<void> {
  try {
    modified = await writeFile(path, text, { unlessChangedSince: modified });
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'VersionError')) throw error;
    if (confirm('Another app has changed this file. Write over it?'))
      modified = await writeFile(path, text);
  }
}
```

## 削除する

`moveToTrash()` は、ファイルやフォルダーをゴミ箱に移動します。ユーザーが元に戻せるため、通常はこちらを使ってください。Windows では、ゴミ箱に入らない大きさのファイルや、ゴミ箱のないドライブの場合に、完全に削除するかどうかの確認が表示されます。

`deleteForever()` は、確認なしで完全に削除します。

`files` に指定したフォルダーそのものと、それを含むフォルダーは、移動も削除もできません。

## 大量のファイルや大きなファイルを扱う

- フォルダーの中をすべて取得するには、フォルダーごとに `listFolder()` を呼び出さず、`deep` を指定します。3 万ファイルの一覧は、約 0.1 秒で取得できました（Linux の開発環境で測定）
- 小さなファイルが多数ある場合は、`readFiles()` でまとめて読み込みます
- 大きなファイルは、`streamFile()` で少しずつ読み込みます。一部だけを読み込むには、`readFile(path, { from, length })` を使います
- `@okeru/webview/files` の関数は、Worker の中では使えません。ページで読み込み、`postMessage(bytes, [bytes.buffer])` で Worker に渡してください

## パスとハンドルを相互に変換する

Web 標準の `FileSystemFileHandle` や `FileSystemDirectoryHandle` を受け取るライブラリには、`openFile(path)` と `openFolder(path)` の戻り値を渡します。`pathOf(handle)` は、ユーザーが選択したファイルやフォルダーのハンドルからパスを取得します。

okeru のハンドルは、IndexedDB に保存できません。ほかのウィンドウや Worker に `postMessage()` で渡すこともできません。代わりにパスを渡してください。

## OS による違い

- パスの区切りは、Windows では `\`、macOS と Linux では `/` です。パスを組み立てるときは、`listFolder()` が返す `path` を使うと、区切りを意識せずに済みます
- macOS では、ユーザーが選択していない「デスクトップ」「書類」「ダウンロード」、外付けドライブ、ネットワーク上のフォルダーに初めてアクセスするときに、OS がユーザーに許可を求めます
- macOS では、日本語の濁点や半濁点を含むファイル名が、分解された文字（NFD）で返ることがあります。名前を比較するときは、両方を `normalize()` で変換してください
- Windows では、末尾が `.` や空白の名前や、Windows がファイル名に使えない文字（`*`、`?` など）を含むパスは使えません
