# データの保存

`localStorage` や IndexedDB など、Web の保存機能をブラウザと同じように使えます。ウィンドウを閉じてもデータは残り、オプションの指定も不要です。このページでは、データの種類ごとの保存先と、データが失われる場合について説明します。

| データの種類                         | 保存先                                |
| ------------------------------------ | ------------------------------------- |
| 設定、下書き                         | `localStorage`                        |
| 件数の多いデータ、画像               | IndexedDB                             |
| パスワードやトークン                 | [`setSecret()`](secrets.md)           |
| ユーザーが作成し、残しておきたいもの | [ユーザーが選んだファイル](files.md)  |
| アプリが決めたフォルダーのファイル   | [パスを指定したファイル操作](disk.md) |

`localStorage` と IndexedDB は、アプリのすべてのウィンドウで共有されます。

## パソコン上の保存場所

`io.example.app` は、アプリの `id` に置き換えてください。

| OS      | フォルダー                                                                                                                        |
| ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | ページが保存したデータは `~/Library/WebKit/io.example.app`、okeru が記録する情報は `~/Library/Application Support/io.example.app` |
| Windows | `%LOCALAPPDATA%\io.example.app`                                                                                                   |
| Linux   | `~/.local/share/io.example.app`                                                                                                   |

これらのファイルは WebView が管理しています。OS のバージョンによって形式が変わる可能性があるため、アプリのコードから直接読み取ったり、コピーしたりしないでください。[Microsoft Store](store.md) からインストールしたアプリでは、別の場所に保存されます。

## データが残る場合と失われる場合

| 操作                               | 保存したデータ                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 新しいバージョンをインストールする | 残る                                                                                                   |
| アプリを削除する                   | 残る。もう一度インストールすると使える。Microsoft Store のアプリでは、Windows がアプリと一緒に削除する |
| アプリの `id` を変更する           | 読み込めなくなる。元の `id` に戻すと、また使える                                                       |
| `dev` でアプリを開く               | [別のデータ](developing.md#完成したアプリとの違い)として扱われる                                       |
| 別のパソコンに買い替える           | 引き継がれない                                                                                         |

新しいバージョンのアプリは、古いバージョンが保存したデータを読み込みます。形式の変更に対応できるように、データの形式のバージョンも一緒に保存してください。

## バックアップを保存できるようにする

大切なデータを、WebView の中だけに置かないでください。ファイルへのバックアップと、そこから元に戻す機能を用意します。

```ts
import type {} from '@okeru/webview/page';

export async function saveCopy(): Promise<void> {
  const file = await showSaveFilePicker({ suggestedName: 'notes-backup.json' });
  const writing = await file.createWritable();
  await writing.write(JSON.stringify({ version: 1, notes: localStorage.getItem('notes') ?? '[]' }));
  await writing.close();
}

export async function takeBack(): Promise<boolean> {
  const [file] = await showOpenFilePicker();
  const chosen = await file!.getFile();
  const copy = JSON.parse(await chosen.text());
  if (copy.version !== 1 || typeof copy.notes !== 'string') return false;
  localStorage.setItem('notes', copy.notes);
  return true;
}
```

ユーザーがキャンセルすると、どちらも `AbortError` で失敗します。`takeBack()` のあとは、ページを再読み込みするか、新しいデータを表示し直してください。トークンはバックアップに含めないでください。
