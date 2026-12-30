# インストール

okeru を開発用の依存パッケージ（devDependencies）としてプロジェクトに追加します。

```sh
bun add -d @okeru/pwa@alpha
```

コマンドに `@alpha` などのタグが付いている場合は、付けたまま実行してください。このガイドは、そのタグで入るバージョンを説明しています。タグを外すと最新の正式版が入り、このガイドの機能の一部は使えません。

パッケージ名は `@okeru/pwa` ですが、一緒にインストールされるコマンドの名前は `okeru` です。まだプロジェクトがない場合は、[最初のアプリ](first-app.md)から始めてください。npm のコマンドは [npm を使う場合](#npm-を使う場合)にあります。

## セットアップ

1. **画像を置く。** `public`（SvelteKit では `static`）に、アイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置きます。[すべてのアイコン](name-and-icon.md#アイコン)をこの画像から生成します
2. **ビルドに組み込む。** Vite では、下のようにプラグインを追加します。ほかの環境については[フレームワーク](frameworks/index.md)を参照してください
3. **ページから起動する。** ブラウザで実行されるコードから `startPwa()` を呼び出します。更新の通知やインストールボタンが不要なら省略できます

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

```ts
import { startPwa } from '@okeru/pwa';

startPwa();
```

アプリのどこからも `startPwa()` を呼び出していない場合は、サービスワーカーを起動する小さなスクリプトがビルド時に追加されます。そのままでもアプリはオフラインで動きます。`startPwa()` の呼び出しが必要なのは、[新しいバージョンが届いたことを検知する](updates.md)場合や、[インストールボタン](install-button.md)を表示する場合です。

オプションは、プラグインの引数か [okeru.config.ts](api/config.md) に指定します。最初は何も指定する必要はありません。

ビルドしたら、問題がないかを確認します。

```sh
bunx okeru doctor
```

## 出力されるファイル

ビルドの出力フォルダーに、次のファイルが追加されます。自分で用意したアイコンは上書きせず、マニフェストには足りない項目だけを補います。`sw.js` は常に okeru が出力したものに置き換わります。

| ファイル                              | 内容                                                   |
| ------------------------------------- | ------------------------------------------------------ |
| `manifest.webmanifest`                | アプリ名、色、アイコン（[指定方法](name-and-icon.md)） |
| `icon-192.….png`、`icon-512.….png`    | アイコン                                               |
| `icon-maskable-512.….png`             | Android が端末ごとの形に切り抜くアイコン               |
| `apple-touch-icon.png`、`favicon.ico` | iPhone 用のアイコンと、ブラウザのタブ用のアイコン      |
| `sw.js`                               | サービスワーカー                                       |
| `okeru-start.js`                      | `startPwa()` をどこからも呼び出していない場合だけ出力  |

ビルドのたびに生成し直すので、コミットしないでください。

## パッケージ

| npm パッケージ                                                   | 用途                                                                      |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [`@okeru/pwa`](https://www.npmjs.com/package/@okeru/pwa)         | ブラウザからインストールでき、オフラインでも動くアプリ                    |
| [`@okeru/webview`](https://www.npmjs.com/package/@okeru/webview) | ファイルとして配布し、[専用のウィンドウ](../webview/index.md)で開くアプリ |
| [`@okeru/mobile`](https://www.npmjs.com/package/@okeru/mobile)   | [ストア](../mobile/index.md)で公開する、iPhone・iPad・Android のアプリ    |

どれか 1 つだけでも使えます。3 つのパッケージは、常に同じバージョン番号で同時にリリースします。`@okeru/pwa` は、0.1.0-alpha.2 までは `@okeru/okeru` という名前でした。

### プレリリース

1.0.0 までは、0.2.0 のようなバージョンで API の名前などが変わる可能性があります。各バージョンの変更点は[新着情報](whats-new.md)にまとめています。プレリリース版には、段階に応じて次のタグを付けます。

```sh
bun add -d @okeru/pwa@rc      # about to become a release
bun add -d @okeru/pwa@beta    # complete, still being tested
bun add -d @okeru/pwa@alpha   # the names may still change
```

まだ存在しないタグもあります。現在あるタグは、次のコマンドで確認できます。

```sh
bun info @okeru/pwa dist-tags
```

## 公開済みのアプリに追加する場合

vite-plugin-pwa や next-pwa、または自作のサービスワーカーを使っているアプリでは、そのサービスワーカーがユーザーの端末に残っています。公開する前に[ほかのライブラリからの移行](moving.md)を読んでください。

## npm を使う場合

このガイドのコマンドは [Bun](https://bun.sh) 用です。npm（Node 22.12 以降）では、次のように読み替えてください。

| Bun                   | npm                                                          |
| --------------------- | ------------------------------------------------------------ |
| `bun add -d <name>`   | `npm install -D <name>`                                      |
| `bun install`         | `npm install`                                                |
| `bun run build`       | `npm run build`                                              |
| `bunx okeru`          | `npx okeru`                                                  |
| `bun create vite app` | `npm create vite@latest app`（オプションの前に `--` が必要） |
