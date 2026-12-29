# 3 つの OS で作る

できるのは、コマンドを動かした OS のアプリです。GitHub Actions なら、1 つのワークフローで 3 つとも作れます。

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

**Actions → Apps → Run workflow** で始めます。インストーラーは、その実行のページの一番下にあります。

- Mac 用は、Apple シリコンと Intel の両方で動きます。`--mac arm64` か `--mac x64` を付けると、その種類だけで動く小さいものになります
- Windows 用は x64 で、ARM の Windows でも動きます
- Linux 用は、動かした機械と同じ種類です。ARM 用も作るなら `ubuntu-24.04-arm` を足します
- 署名するなら、最後のほうのステップの間に[署名](signing.md)のコマンドを入れ、証明書はリポジトリの secrets に置きます

okeru は、npm に版を出す前に毎回、同じ手順で小さなアプリを作って試しています。このファイルは 2026-12-29 に 0.1.0-alpha.6 で動かし、3 つの OS のインストーラーができました。

## 新しい版を配る

アプリは、自分では新しくなりません（[理由](limits.md)）。新しいインストーラーを配ってください。前の版の上にそのまま入り、アプリが保存したものは残ります。画面から自分のサーバーに最新の版をたずねて、ダウンロードのページへ案内することもできます。OS に出る版は、`--app-version` を書かなければ `package.json` から取ります。
