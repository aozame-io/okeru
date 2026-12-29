# コードからアプリを作成する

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

Node と Bun のどちらでも実行できます。作成されるのは、実行した OS 用のアプリです。

## `pack(options)`

作成したアプリのパスを返します。実行ファイルのパスで、macOS では `.app` のパスです。

| オプション | 省略時の値 | 説明                                                                                                |
| ---------- | ---------- | --------------------------------------------------------------------------------------------------- |
| `page`     |            | ビルドした Web アプリのフォルダー                                                                   |
| `outdir`   |            | 出力先のフォルダー。毎回作り直される。関係のないファイルがあるとエラーになる                        |
| `id`       |            | ほかのアプリと重複しない識別子。例: `io.example.app`。配布後は変更しない                            |
| `version`  | `0.0.0`    | OS に表示されるバージョン。`package.json` から自動で読み取るのは、コマンドラインの場合だけ          |
| `allow`    | `{}`       | [権限の指定](../permissions.md)。値の文字列は、macOS がカメラやマイクの許可を求めるときに表示される |
| `mac`      | 両方       | `'arm64'` または `'x64'`                                                                            |

## `makeInstaller(options)`

インストーラーのパスを返します。

| オプション | 省略時の値 | 説明                                                                                                         |
| ---------- | ---------- | ------------------------------------------------------------------------------------------------------------ |
| `app`      |            | `pack()` の戻り値、または `pack()` で出力したフォルダー                                                      |
| `outdir`   |            | 出力先のフォルダー                                                                                           |
| `maker`    | アプリ名   | アプリの作成者                                                                                               |
| `choices`  | `false`    | [インストール方法をユーザーが選べる](../installer.md#インストール方法をユーザーが選べるようにする)ようにする |
| `license`  |            | 使用許諾のテキストファイルのパス                                                                             |
| `welcome`  |            | 最初に表示する文章のテキストファイルのパス                                                                   |
| `picture`  |            | PNG 画像のパス（[サイズ](../installer.md#表示をカスタマイズする)）                                           |
