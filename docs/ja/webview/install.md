# インストール

パッケージを開発用の依存関係としてプロジェクトに追加します。

```sh
bun add -d @okeru/webview
```

パッケージにはウィンドウを表示するプログラムが全 OS 分含まれており、合計で約 8 MB です。アプリに同梱されるのは、ビルドした OS 用のものだけです。npm のコマンドは [npm を使う場合](#npm-を使う場合)にあります。

## ビルドの条件

| フォルダーに必要なファイル                    | 用途                                                                                                                                                                                                                                                                                |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.html`                                  | ウィンドウで開くページ                                                                                                                                                                                                                                                              |
| `manifest.webmanifest` または `manifest.json` | 省略できる。`name` はアプリ名、`short_name` はファイル名（省略すると `name` を使う）、`icons` はアイコン、`background_color` はページが表示されるまでのウィンドウの背景色、`file_handlers` はアプリで開くファイルの種類、`protocol_handlers` はアプリで開く[リンク](links.md)に使う |

マニフェストがない場合や、マニフェストに書かれていない項目は、[`@okeru/pwa`](../pwa/index.md) と同じ方法で補います。

- **名前**: `index.html` の `<title>` を使います。`<title>` がなければ、`package.json` の `name` を使います
- **アイコン**: `public`（SvelteKit では `static`）の `icon.svg`、`icon.png` などから作成します。使える形式と選び方は、[`@okeru/pwa` のアイコン](../pwa/name-and-icon.md#アイコン)と同じです。別の場所の画像は、[`icon`](api/config.md) で指定できます

マニフェストの `icons` にも、同じ形式の画像を書けます。複数ある場合は、SVG、または `sizes` が最も大きいものを使います。

ダークモードに対応したページでは、ダークモード用の背景色を `color_scheme_dark` に書きます。[Web アプリマニフェスト](https://www.w3.org/TR/appmanifest/)の書き方と同じです。どちらの色を使うかは、ウィンドウを開くときの OS の設定で決まります。

```json
{
  "background_color": "#ffffff",
  "color_scheme_dark": { "background_color": "#1b1b1f" }
}
```

ビルドは、`/my-app/` のようなサブフォルダーではなく、`/` で配信する設定にしてください。

## アプリを作成する

```sh
bun run build
bunx @okeru/webview --id io.example.app
```

ビルドの出力フォルダー（`dist`、`build`、`out` など）は自動で検出します。別のフォルダーを使う場合は、`bunx @okeru/webview www --id io.example.app` のように先頭に書きます。コマンドを実行した OS 用のアプリが `native` に出力されます。

| OS      | `native` に出力されるもの                                      |
| ------- | -------------------------------------------------------------- |
| macOS   | `<名前>.app`。Apple シリコンの Mac 用                          |
| Windows | `<名前>.exe` と必要なファイル。フォルダーごと配布する          |
| Linux   | 実行ファイル `<名前>` と必要なファイル。フォルダーごと配布する |

`native` と `release` を `.gitignore` に追加してください。

オプションが多い場合は、[okeru.config.ts](api/config.md) にまとめて書けます。Vite を使っている場合は、[プラグイン](api/config.md#vite-で使う)を追加すると、ビルドの最後にアプリが作成されます。

> [!IMPORTANT]
> `--id` には、`io.example.app` のように、ほかのアプリと重複しない識別子を指定します。アプリを配布したあとは、絶対に変更しないでください。アプリが保存したデータはこの識別子で管理されるため、変更すると、ユーザーがそれまでに作成したデータが見えなくなります。

## バージョン

`@okeru/webview` と [`@okeru/pwa`](../pwa/install.md#パッケージ) は、同じバージョン番号で同時にリリースします。片方だけでも使えます。1.0.0 までは、0.2.0 のようなバージョンで API の名前などが変わる可能性があります。各バージョンの変更点は[新着情報](whats-new.md)を参照してください。

## npm を使う場合

このガイドのコマンドは [Bun](https://bun.sh) 用です。npm（Node 22.12 以降）では、次のように読み替えてください。

| Bun                   | npm                                                          |
| --------------------- | ------------------------------------------------------------ |
| `bun add -d <name>`   | `npm install -D <name>`                                      |
| `bun install`         | `npm install`                                                |
| `bun run build`       | `npm run build`                                              |
| `bunx @okeru/webview` | `npx @okeru/webview`                                         |
| `bun create vite app` | `npm create vite@latest app`（オプションの前に `--` が必要） |
