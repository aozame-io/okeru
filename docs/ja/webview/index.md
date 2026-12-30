---
layout: home
title: Web アプリをデスクトップアプリにする
hero:
  name: '@okeru/webview'
  text: Web アプリを、<wbr>専用のウィンドウで開く
  tagline: ビルドした Web アプリから、macOS、Windows、Linux 用のアプリを作ります。ブラウザを同梱する必要も、Rust を書く必要もありません。
  actions:
    - theme: brand
      text: はじめる
      link: /ja/webview/introduction
    - theme: alt
      text: 最初のアプリを作る
      link: /ja/webview/first-app
features:
  - title: サイズが小さい
    details: ウィンドウを表示するプログラムは約 3 MB です。ページの表示には、OS に搭載されている WebView を使います。
    link: /ja/webview/introduction
  - title: Web 標準の API で書ける
    details: ファイルの読み書きや通知を、Chrome や Edge と同じ API で使えます。
    link: /ja/webview/in-the-window
  - title: デスクトップアプリの機能
    details: メニュー、トレイ、グローバルショートカット、ログイン時の自動起動を使えます。
    link: /ja/webview/menus
  - title: 使えるのは許可した機能だけ
    details: カメラやフォルダーなど、アプリが使う機能をあらかじめ指定します。指定していない機能は使えません。
    link: /ja/webview/permissions
  - title: インストーラーを作れる
    details: 1 つのコマンドで .dmg、-setup.exe、.deb を作ります。--sign を付けると、署名と Apple の公証まで済みます。GitHub Actions で 3 つとも作る手順も用意しています。
    link: /ja/webview/installer
  - title: 自動更新
    details: アプリが新しいバージョンに自動で切り替わります。受け入れるのは、開発者が署名したバージョンだけです。書き方は @okeru/pwa と同じです。
    link: /ja/webview/updates
  - title: 実際のウィンドウでテストできる
    details: 3 つの OS のどれでも、テストコードからウィンドウ内のクリック、入力、表示の確認ができます。
    link: /ja/webview/testing
---

## ビルドしたアプリを開く

```sh
bun add -d @okeru/webview@alpha
bun run build
bunx @okeru/webview dist --id io.example.app
```

実行した OS 用のアプリが `native` に出力されます。ビルドに必要な条件は[インストール](install.md)、インストーラーを作るまでの流れは[最初のアプリ](first-app.md)で説明しています。
