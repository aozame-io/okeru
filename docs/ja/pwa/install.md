# インストール

okeru を、開発用の依存パッケージとしてプロジェクトに足します。

```sh
npm install -D @okeru/pwa
```

パッケージの名前は `@okeru/pwa`、入ってくるコマンドの名前は `okeru` です。プロジェクトがまだ無いなら、[最初のアプリ](first-app.md)から始めてください。

## 用意する

1. **画像を置く。** `package.json` の隣に、1024x1024 の正方形の `icon.png` を置きます。[すべてのアイコン](name-and-icon.md#アイコン)がここから作られます
2. **ビルドに足す。** Vite では、下のプラグインです。ほかは[フレームワーク](frameworks/index.md)を見てください
3. **画面で始める。** ブラウザで動くコードの中で、1 回だけ呼びます

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

```ts
import { startPwa } from '@okeru/pwa';

startPwa();
```

アプリのどこでも `startPwa()` を呼んでいなければ、サービスワーカーを動かす小さなスクリプトをビルドが足します。それだけでもオフラインで動きます。[新しい版が来たことを知らせる](updates.md)ときや、[インストールのボタン](install-button.md)を出すときに、この呼び出しが要ります。

ビルドしたら、まちがいが無いかを見ます。

```sh
npx okeru doctor
```

## 書き出すもの

ビルドのフォルダに、次のファイルが加わります。自分で作ったファイルがあれば、そちらがそのまま残ります。

| ファイル                              | 中身                                             |
| ------------------------------------- | ------------------------------------------------ |
| `manifest.webmanifest`                | 名前・色・アイコン（[詳しく](name-and-icon.md)） |
| `icon-192.….png`、`icon-512.….png`    | アイコン                                         |
| `icon-maskable-512.….png`             | Android が形に合わせて切り抜くアイコン           |
| `apple-touch-icon.png`、`favicon.ico` | iPhone 用と、タブ用                              |
| `sw.js`                               | サービスワーカー                                 |
| `okeru-start.js`                      | `startPwa()` をどこでも呼んでいないときだけ      |

ビルドのたびに作り直すので、コミットはしません。

## パッケージ

| npm のパッケージ                                                 | 用途                                                            |
| ---------------------------------------------------------------- | --------------------------------------------------------------- |
| [`@okeru/pwa`](https://www.npmjs.com/package/@okeru/pwa)         | ブラウザからインストールできて、つながらなくても使えるアプリ    |
| [`@okeru/webview`](https://www.npmjs.com/package/@okeru/webview) | ファイルとして配り、[自分の窓](../webview/index.md)で開くアプリ |

片方だけでも使えます。どちらも、いつも同じ版で同時に出ます。`@okeru/pwa` は、0.1.0-alpha.2 まで `@okeru/okeru` という名前でした。

### プレリリース

正式版はまだありません。いま入るのは試作版（alpha）で、名前などが変わることがあります。版ごとの変更は[新着情報](whats-new.md)にあります。これから先、正式版になる前の版には専用のタグが付きます。

```sh
npm install -D @okeru/pwa@rc      # about to become a release
npm install -D @okeru/pwa@beta    # complete, still being tested
npm install -D @okeru/pwa@alpha   # the names may still change
```

タグは、いつもあるとは限りません。いまあるものは、これで分かります。

```sh
npm view @okeru/pwa dist-tags
```

## もう公開しているアプリに足すとき

vite-plugin-pwa や next-pwa、自分で書いたサービスワーカーを使っていたなら、使う人の端末にはそれが残っています。公開する前に、[ほかのライブラリから乗り換える](moving.md)を読んでください。
