# 3 つの OS 向けに作成する

作成できるのは、コマンドを実行した OS 用のアプリです。GitHub Actions を使うと、1 つのワークフローで 3 つの OS 用のアプリを作成できます。

```yaml
# .github/workflows/apps.yml
name: Apps
on: workflow_dispatch

jobs:
  app:
    strategy:
      matrix:
        os: [macos-latest, windows-latest, ubuntu-latest]
    runs-on: ${{ matrix.os }}
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - run: npm run build
      - run: npx @okeru/webview dist --id io.example.app
      - name: NSIS, which makes the installer for Windows
        if: runner.os == 'Windows'
        run: choco install nsis --yes --no-progress
      - run: npx @okeru/webview installer native --maker "Example <hello@example.com>"
      - uses: actions/upload-artifact@v7
        with:
          name: ${{ matrix.os }}
          path: release
```

**Actions → Apps → Run workflow** から実行します。インストーラーは、実行結果のページの一番下からダウンロードできます。

- macOS 用のアプリは、Apple シリコンと Intel の両方で動きます。`--mac arm64` または `--mac x64` を付けると、指定した種類の Mac 専用になり、サイズが小さくなります
- Windows 用のアプリは x64 向けで、ARM 版の Windows でも動きます
- Linux 用のアプリは、作成したパソコンと同じ種類の CPU 向けになります。ARM 用も作成する場合は `ubuntu-24.04-arm` を追加します
- 署名する場合は、アプリの作成とインストーラーの作成の間にアプリへの署名を、インストーラーの作成とアップロードの間にインストーラーへの署名（macOS では公証）を追加します（[署名](signing.md)）。証明書はリポジトリの Secrets に保存します

okeru でも、npm に公開する前に、同じ手順で小さなアプリを作成して動作を確認しています（[確認の範囲](introduction.md#動作確認の範囲)）。このワークフローは 2026 年 12 月 29 日に 0.1.0-alpha.6 で実行し、3 つの OS それぞれのインストーラーを作成できることを確認しました。

## 新しいバージョンを配布する

アプリは自動では更新されません（[理由](limits.md)）。新しいインストーラーを配布してください。以前のバージョンに上書きインストールされ、アプリが保存したデータは残ります。ページから自分のサーバーに最新バージョンを問い合わせ、ダウンロードページへのリンクを表示することもできます。バージョンは `package.json` から読み取られるため、`--app-version` は省略してかまいません。
