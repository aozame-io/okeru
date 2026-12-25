# 最初のアプリ

Vite で小さなアプリを作り、サーバーを止めても開くところまで進みます。Node 22.12 以上が必要です。

## 1. アプリを作る

```sh
npm create vite@latest my-app -- --template vanilla-ts
cd my-app
npm install
```

## 2. okeru を入れる

> [!IMPORTANT]
> okeru はまだ npm にありません。**`npm install okeru` は実行しないでください。** okeru のパッケージの名前は `@okeru/okeru` で、`okeru` だけの名前のパッケージがあれば、別の人のものです。`my-app` の隣のフォルダで、パッケージを自分で作ります。必要な道具は [mise](https://mise.jdx.dev) が入れます。
>
> ```sh
> cd ..
> git clone https://github.com/aozame-io/okeru
> cd okeru
> mise trust
> mise install
> npm pack
> ```

`my-app` に戻って、入れます。

```sh
cd ../my-app
npm install -D ../okeru/okeru-okeru-0.0.0.tgz
```

`package.json` の隣に、1024x1024 の正方形の画像を `icon.png` という名前で置きます。アイコンはすべてこの 1 枚から作られます。

その隣に `vite.config.ts` を作ります。

```ts
// vite.config.ts
import { okeru } from '@okeru/okeru/vite';

export default { plugins: [okeru()] };
```

`src/main.ts` の最後に、これを足します。

```ts
import { startPwa } from '@okeru/okeru';

startPwa();
```

## 3. つながらない状態で試す

```sh
npm run build
npx vite preview
```

ビルドの最後に、いくつのファイルを残すかが出ます。<http://localhost:4173> を開いて少し待ち、Ctrl+C で**サーバーを止めて**ください。ページを読み直しても、そのまま開きます。

`npm run dev` はコードを書くためのもので、オフラインでは動きません。試すときは、ビルドして preview で見ます。

## 4. インストールする

もう一度 `npx vite preview` を動かします。Chrome と Edge では、アドレスバーにインストールのボタンが出ます。アプリは専用の窓で、用意したアイコンで開きます。

## 5. 書き換える

`src/main.ts` の文字を変えてもう一度ビルドし、preview を動かしたままページを読み直します。1 回目はまだ古い文字です。アプリは端末から開き、そのあとで新しい版を探すからです。2 回目に新しい文字になります。使う人にボタンで知らせる方法は[更新](updates.md)にあります。

## 6. 公開する

`dist` を、**HTTPS** で配れる場所に置きます。ブラウザがこれらを許すのは HTTPS と `localhost` だけです。家の中のパソコンのアドレス（`http://192.168…`）をスマートフォンで開いても、動きません。

次は、[つながらないときに何が出るかを決める](offline.md)か、[インストールのボタンを付ける](installing.md)へ。
