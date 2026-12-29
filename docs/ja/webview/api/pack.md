# コードから使う

```ts
import { makeInstaller, pack } from '@okeru/webview';

const app = await pack({
  page: 'dist',
  outdir: 'native',
  id: 'io.example.app',
  version: '1.2.3',
  allow: { notifications: '', camera: 'To show you to the others' },
});
const installer = await makeInstaller({ app, outdir: 'release', choices: true });
console.log(installer);
```

Node でも Bun でも動きます。できるのは、動かした OS のアプリです。

## `pack(options)`

開くものの場所が返ります。プログラムか、Mac では `.app` です。

| 設定      | 書かないとき | 意味                                                                                          |
| --------- | ------------ | --------------------------------------------------------------------------------------------- |
| `page`    |              | ビルドした Web アプリのフォルダー                                                             |
| `outdir`  |              | 書き出すフォルダー。毎回作り直す。ほかのものが入っていればエラー                              |
| `id`      |              | ほかのアプリと重ならない名前。`io.example.app` など。あとから変えない                         |
| `version` | `0.0.0`      | OS に出る版。`package.json` から取るのは、コマンドで作るときだけ                              |
| `allow`   | `{}`         | [アプリが使うもの](../permissions.md)。文は、Mac がカメラとマイクを使ってよいか聞くときに出る |
| `mac`     | 両方         | `'arm64'` か `'x64'`                                                                          |

`version` は `1.2.3` や `1.2.3-beta.4` のように数字で始めます。前に `v` は付けません。

設定に間違いがあると、何も書き出さずに止まり、どの設定がなぜいけないかを表示します。manifest の間違っている所は、ブラウザと同じように外して作り、そのことを表示します。

## `makeInstaller(options)`

インストーラーの場所が返ります。

| 設定      | 書かないとき | 意味                                                                     |
| --------- | ------------ | ------------------------------------------------------------------------ |
| `app`     |              | `pack()` が返したもの。または、書き出したフォルダー                      |
| `outdir`  |              | 書き出すフォルダー                                                       |
| `maker`   | アプリの名前 | 作った人                                                                 |
| `choices` | `false`      | [入れる人が選べる](../installer.md#入れる人が選べるようにする)ようにする |
| `license` |              | 使用許諾の文の場所                                                       |
| `welcome` |              | 最初に出す文の場所                                                       |
| `picture` |              | PNG の絵の場所（[大きさ](../installer.md#見た目を変える)）               |
