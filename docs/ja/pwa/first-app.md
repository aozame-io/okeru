# 最初のアプリ

Vite で小さなアプリを作り、サーバーを止めた状態でも開けるようにします。[Bun](https://bun.sh) が必要です。[npm でも進められます](install.md#npm-を使う場合)。

## 1. アプリを作る

```sh
bun create vite my-app --template vanilla-ts
cd my-app
bun install
```

## 2. okeru を追加する

```sh
bun add -d @okeru/pwa@alpha
```

コマンドに `@alpha` などのタグが付いている場合は、付けたまま実行してください。このガイドは、そのタグで入るバージョンを説明しています。タグを外すと最新の正式版が入り、このガイドの機能の一部は使えません。

パッケージ名は `@okeru/pwa` ですが、一緒にインストールされるコマンドの名前は `okeru` です。

`public` フォルダーに、アイコンの画像を `icon.svg` という名前で置きます。SVG がなければ、1024x1024 の正方形の画像を `icon.png` という名前で置きます。すべてのアイコンをこの画像から生成します。画像がまだなければ、プロジェクトに最初から入っている画像を使います。

```sh
cp public/favicon.svg public/icon.svg
```

`package.json` と同じ場所に `vite.config.ts` を作ります。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

`src/main.ts` の末尾に、次のコードを追加します。

```ts
import { startPwa } from '@okeru/pwa';

startPwa();
```

## 3. オフラインで試す

```sh
bun run build
bunx vite preview
```

ビルドすると、キャッシュされるファイルの数が表示されます。<http://localhost:4173> を開いて少し待ってから、Ctrl+C で**サーバーを止めて**ください。ページを再読み込みしても、アプリはそのまま表示されます。

`bun run dev` は開発用で、オフラインでは動きません。オフラインの動作を確認するときは、ビルドしてからプレビューを使ってください。

## 4. インストールする

もう一度 `bunx vite preview` を実行します。Chrome と Edge では、アドレスバーにインストールボタンが表示されます。インストールすると、用意した画像がアプリのアイコンになり、アプリは専用のウィンドウで開きます。

## 5. アプリを変更する

プレビューを実行したまま `src/main.ts` の文字を変えてもう一度ビルドし、ページを再読み込みします。1 回目の再読み込みでは、まだ古い文字が表示されます。アプリは端末のキャッシュから開き、そのあとで新しいバージョンを確認するためです。2 回目の再読み込みで、新しい文字が表示されます。更新用のボタンをユーザーに表示する方法は[更新](updates.md)で説明しています。

## 6. 公開する

**HTTPS** で配信できるホスティングサービスに `dist` をアップロードします。ブラウザがサービスワーカーやインストールを許可するのは、HTTPS と `localhost` だけです。自宅のネットワーク内にあるパソコンのアドレス（`http://192.168…`）をスマートフォンで開いても動きません。アップロードしたら、正しく配信されているかを okeru で確認します。

```sh
bunx okeru doctor https://your-app
```

次は、[オフラインで表示するものを決める](offline.md)か、[インストールボタンを追加する](install-button.md)に進んでください。
