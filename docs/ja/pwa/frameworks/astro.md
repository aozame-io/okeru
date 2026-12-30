# Astro

## セットアップ

先に[パッケージをインストール](../install.md)してください。`public` に、アイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置き、`scripts` に `okeru` を追加します。

```json
{ "scripts": { "dev": "okeru clean && astro dev", "build": "astro build && okeru" } }
```

`okeru clean` は、`localhost` で試したビルドのサービスワーカーを削除します。実行しないと、古いアプリが表示され続けます。

## アプリの状態を表示する

Astro コンポーネントを使えば、ブラウザ側のフレームワークは不要です。`<PwaNotice />` をレイアウトに置いてください。

```astro
<!-- src/components/PwaNotice.astro -->
<button id="update" hidden>
  Show the new version
</button>
<script>
  import { startPwa } from '@okeru/pwa';

  const pwa = startPwa();
  const button = document.querySelector('#update');
  pwa.subscribe(({ ready }) => {
    button.hidden = !ready;
  });
  button.addEventListener('click', () => pwa.update());
</script>
```

## オフライン用のページ

Astro は `src/pages/offline.astro` を `offline/index.html` に出力するため、okeru はこのページを自動では見つけられません。次のいずれかの方法で対応してください。

- `astro.config.mjs` に `build: { format: 'file' }` を指定する
- `okeru --offline offline/index.html` のようにファイルを指定する
- 完成した `offline.html` を `public` に置く

## サーバーを使う場合

サーバーでレンダリングするページの `<head>` に、[マニフェストへのリンク](../name-and-icon.md#サーバーがレンダリングするページのタグ)を追加してください。一度表示したページをオフラインでも開けるようにするには、`okeru --visited '/articles/*'` のように指定します（[サーバーがレンダリングするページ](../server-pages.md)）。動作は `@astrojs/node` で確認しています。

サンプルアプリの[レシピ](https://github.com/aozame-io/okeru/tree/main/examples/reader)は Astro で作っています。このアプリは、表示したページだけをキャッシュします。
