# 公開

okeru が出力するのは静的ファイルなので、特別なホスティングサービスは必要ありません。ただし、アプリをインストールできるか、新しいバージョンが届くかは、次の条件に左右されます。

## 公開先の条件

| 条件                                                          | 理由                                                                                               |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| HTTPS で配信する                                              | `localhost` を除き、サービスワーカーは HTTPS でなければ動かない                                    |
| `sw.js` に `Cache-Control: no-cache` を付ける                 | 付けないと、CDN のキャッシュの期限が切れるまで新しいバージョンが届かない                           |
| 出力フォルダー全体を一度にアップロードする                    | `sw.js` にはすべてのファイル名が記載されており、1 つでも欠けていると新しいバージョンに更新されない |
| ファイルを変更せずに配信する                                  | 公開先がページやスクリプトを書き換えると、ビルドの出力とは異なる内容が配信される                   |
| シングルページアプリでは、すべての URL に `index.html` を返す | オンラインのときは、`/settings` のような URL へのリクエストが公開先に送られる                      |

`sw.js` 以外のファイルの `Cache-Control` には、どのような値を指定してもかまいません。

## サイト内のサブフォルダーで公開する

`https://example.com/notes/` のようなサブフォルダーで公開する場合は、そのパスを okeru に伝える必要があります。Vite、Nuxt、SvelteKit では各ツールの設定（Vite では `base`）から、Next.js では `basePath` から自動で読み取ります。それ以外の環境では `okeru --base /notes/` と指定してください。

1 つのサイトで複数のアプリを公開する場合は、アプリごとにフォルダーを分けてください。各アプリのキャッシュは okeru が別々に管理します。マニフェストに `id` を指定する場合は、先に [`id` の扱い](name-and-icon.md#アプリ名と色)を読んでください。

## GitHub Pages

次のワークフローは、`main` ブランチに push するたびに Vite のアプリをビルドして公開します。最初に一度だけ、リポジトリの設定で **Pages → Source → GitHub Actions** を選んでください。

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

GitHub Pages では、すべてのファイルがブラウザに 10 分間キャッシュされ、この設定は変更できません。okeru は新しいバージョンを確認するとき、このキャッシュを使わずに取得します。また、GitHub Pages は、対応するファイルのない URL に対して `404.html` を返します。そのような URL を使うアプリでは、`index.html` を `404.html` という名前でもコピーしてください。

## 公開後の確認

公開先から正しく配信されているかを okeru で確認します。このコマンドは、初めてアクセスしたときと同じように、ページとすべてのファイルを取得します。

```sh
npx okeru doctor https://your-app
```

検出される問題については [okeru doctor](doctor.md) で説明しています。
