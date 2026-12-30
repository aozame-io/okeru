# コードからアプリを作成する

```ts
import { makeInstaller, pack } from '@okeru/webview';

const app = await pack({
  page: 'dist',
  outdir: 'native',
  id: 'io.example.app',
  version: '1.2.3',
  allow: { notifications: true, camera: 'To show you to the others' },
});
const installer = await makeInstaller({ app, outdir: 'release', choices: true });
console.log(installer);
```

Bun と Node のどちらでも実行できます。作成されるのは、実行した OS 用のアプリです。

## `pack(options)`

作成したアプリのパスを返します。実行ファイルのパスで、macOS では `.app` のパスです。

| オプション     | 省略時の値                                                   | 説明                                                                                                                                |
| -------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `page`         |                                                              | ビルドした Web アプリのフォルダー                                                                                                   |
| `outdir`       |                                                              | 出力先のフォルダー。毎回作り直される。関係のないファイルがあるとエラーになる                                                        |
| `id`           |                                                              | ほかのアプリと重複しない識別子。例: `io.example.app`。配布後は変更しない                                                            |
| `icon`         | マニフェストのアイコン。なければ `public` の `icon.svg` など | [アイコン](../install.md#ビルドの条件)の元の画像。[使える形式](../../pwa/name-and-icon.md#アイコン)は `@okeru/pwa` と同じ           |
| `manifest`     | `page` にあるマニフェスト                                    | Web アプリマニフェスト。例: `{ name: 'Notes' }`                                                                                     |
| `root`         | 現在のフォルダー                                             | アプリのフォルダー（`package.json` と `public` のある場所）                                                                         |
| `version`      | `0.0.0`                                                      | OS に表示されるバージョン。`package.json` から自動で読み取るのは、コマンドラインと Vite のプラグインの場合だけ                      |
| `allow`        | `{}`                                                         | [権限の指定](../permissions.md)。値の文字列は、macOS がカメラやマイクの許可を求めるときに表示される                                 |
| `connect`      | `[]`                                                         | [ページの接続先](../connect.md)。例: `https://api.example.com`                                                                      |
| `sites`        | `[]`                                                         | [アプリのウィンドウで開く](../connect.md#ほかのサイトをアプリのウィンドウで開く)ほかのサイト。例: `https://help.example.com`        |
| `files`        |                                                              | `allow` に `files` を指定したアプリで、[ユーザーが選択しなくても使えるフォルダー](../disk.md#アクセスできる範囲)。`{ read, write }` |
| `fileMenu`     | `[]`                                                         | [ファイルの右クリックメニュー](../files.md#ファイルの右クリックメニュー)の項目。`name`、`url`、`files` を書く                       |
| `services`     | `[]`                                                         | アプリで探す、[ネットワークの機器](../devices.md)の種類。`allow` の `network` も必要                                                |
| `command`      | なし                                                         | [ターミナルからアプリを開く](../command.md)ためのコマンド名。例: `notes`                                                            |
| `helper`       |                                                              | [Rust で書いた関数](../rust.md)のフォルダー、またはビルド済みの[独自のプログラム](../helper.md)のパス                               |
| `clickThrough` | `false`                                                      | macOS で、[後ろにあるウィンドウの最初のクリック](../tabs.md#macos-の後ろにあるウィンドウ)をページにも送る                           |
| `errorLog`     | `false`                                                      | アプリで起きたエラーやクラッシュを、ユーザーのパソコンの[ログ](../error-log.md)に記録する                                           |
| `texts`        |                                                              | [Windows のインストーラーの文章](../languages.md#インストーラーの文章)を変える、またはほかの言語を追加する。`{ installer: { … } }`  |
| `update`       |                                                              | `{ from, publicKey }`。[自動更新](../updates.md)のファイルを公開する場所の URL と、公開鍵                                           |
| `mayRun`       | なし                                                         | `any-command` を指定せずに、ページから[実行できるコマンド](../commands.md#実行できるコマンドの限定)。例: `[['ffprobe', '<file>']]`  |

`version` には、`1.2.3` や `1.2.3-beta.4` のように数字で始まる値を指定します。先頭に `v` は付けません。

オプションに問題があると、何も出力せずにエラーで終了し、問題のあるオプションとその理由を表示します。マニフェストに問題のある項目がある場合は、ブラウザと同じようにその項目を無視してアプリを作成し、無視したことを表示します。

## `makeInstaller(options)`

インストーラーのパスを返します。

| オプション | 省略時の値 | 説明                                                                                                                                      |
| ---------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `app`      |            | `pack()` の戻り値、または `pack()` で出力したフォルダー                                                                                   |
| `outdir`   |            | 出力先のフォルダー                                                                                                                        |
| `maker`    | アプリ名   | アプリの作成者                                                                                                                            |
| `choices`  | `false`    | [インストール方法をユーザーが選べる](../installer.md#インストール方法をユーザーが選べるようにする)ようにする                              |
| `license`  |            | 使用許諾のテキストファイルのパス。[言語ごとに指定](../languages.md)できる                                                                 |
| `welcome`  |            | 最初に表示する文章のテキストファイルのパス。言語ごとに指定できる                                                                          |
| `picture`  |            | PNG 画像のパス（[サイズ](../installer.md#表示をカスタマイズする)）                                                                        |
| `sign`     | `false`    | アプリとインストーラーに署名する。`true` または[証明書の指定](../signing.md#証明書が複数ある場合)。`app` のアプリも署名済みのものに変わる |
| `store`    |            | `{ name, publisher, publisherName, languages }`。代わりに [Microsoft Store](../store.md) 用のパッケージを作成する。Windows だけ           |
