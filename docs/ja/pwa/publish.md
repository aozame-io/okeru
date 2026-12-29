# 公開

公開先に求めるのは、ファイルを配ることだけです。ただし、インストールできるか、新しい版が届くかは、次の点で決まります。

## 公開先に要ること

| 要ること                                            | 理由                                                                             |
| --------------------------------------------------- | -------------------------------------------------------------------------------- |
| HTTPS                                               | `localhost` のほかでは、HTTPS でないとサービスワーカーが動かない                 |
| `sw.js` に `Cache-Control: no-cache` を付ける       | 付けないと、CDN の写しの期限が切れるまで、新しい版が届かない                     |
| フォルダの中身を、全部一緒に置く                    | `sw.js` にはすべてのファイルが書いてある。1 つでも無いと、新しい版を受け取らない |
| ファイルをそのまま配る                              | ページやスクリプトを書き換える公開先では、ビルドと違うものが届く                 |
| 1 ページのアプリなら、どのアドレスにも `index.html` | つながっている間は、`/settings` のようなアドレスを公開先に聞きに行く             |

`sw.js` のほかは、どんな `Cache-Control` でもかまいません。

## サイトの中のフォルダに置く

`https://example.com/notes/` に置くアプリは、自分のフォルダを知っている必要があります。Vite・Nuxt・SvelteKit では、それぞれの設定（Vite なら `base`）から okeru に伝わります。Next.js では `basePath` から伝わります。ほかでは、`okeru --base /notes/` と書きます。

1 つのサイトにいくつものアプリを置くなら、1 つずつフォルダを分けてください。okeru が残すものは混ざりません。`id` を書くなら、先に[その意味](name-and-icon.md#名前と色)を読んでください。

## GitHub Pages

Vite のアプリをビルドし、`main` に push するたびに公開します。最初に 1 回だけ、リポジトリの設定で **Pages → Source → GitHub Actions** を選びます。

```yaml
# .github/workflows/pages.yml
name: Pages
on:
  push:
    branches: [main]

jobs:
  pages:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: ${{ steps.pages.outputs.page_url }}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - run: npx vite build --base "/${{ github.event.repository.name }}/"
      - uses: actions/upload-pages-artifact@v5
        with:
          path: dist
      - id: pages
        uses: actions/deploy-pages@v5
```

GitHub Pages は、どのファイルもブラウザに 10 分残させ、これは変えられません。okeru は、新しい版を探すときにその写しを使わないので、困りません。ファイルではないアドレスには `404.html` が出るので、そういうアドレスのあるアプリでは、`index.html` を `404.html` という名前でも置いてください。

## 公開したあと

公開先での配られ方を、okeru に調べさせます。初めて開いた人と同じように、ページと全部のファイルを取りに行きます。

```sh
npx okeru doctor https://your-app
```

見つかるものは、[okeru doctor](doctor.md) にあります。
