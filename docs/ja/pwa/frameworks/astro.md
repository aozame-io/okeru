# Astro

## 用意する

`package.json` の隣に、1024x1024 の正方形の `icon.png` を置き、scripts に `okeru` を足します。

```json
{ "scripts": { "dev": "okeru clean && astro dev", "build": "astro build && okeru" } }
```

`okeru clean` は、`localhost` でビルドを試したときに残ったサービスワーカーを片づけます。

## 状態を見せる

Astro の部品なら、ブラウザで動くフレームワークは要りません。`<PwaNotice />` を layout に置いてください。

```astro
<!-- src/components/PwaNotice.astro -->
<button id="update" hidden>Show the new version</button>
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

## つながらないときのページ

Astro は `src/pages/offline.astro` を `offline/index.html` に書き出すので、自動では見つかりません。次のどれかにします。

- `astro.config.mjs` に `build: { format: 'file' }` と書く
- 名前を渡す: `okeru --offline offline/index.html`
- 出来上がった `offline.html` を `public` に置く

## サーバーを動かすとき

サーバーが描くページの head には、[manifest へのリンク](../name-and-icon.md#サーバーが描くページ)が要ります。一度見たらまた開けるページは、`okeru --visited '/articles/*'` のように書きます（[サーバーが描くページ](../server-pages.md)）。試しているのは `@astrojs/node` です。

サンプルの[レシピ](https://github.com/aozame-io/okeru/tree/main/examples/reader)は Astro で作っています。読んだページだけを残します。
