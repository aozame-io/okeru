---
layout: home
title: Web アプリをスマートフォンのアプリにする
hero:
  name: '@okeru/mobile'
  text: Web アプリを、<wbr>スマートフォンのアプリに
  tagline: ビルドした Web アプリから、Xcode と Android Studio のプロジェクトを作ります。Swift や Java を書く必要はありません。
  actions:
    - theme: brand
      text: はじめる
      link: /ja/mobile/introduction
    - theme: alt
      text: 設定を見る
      link: /ja/mobile/api/
features:
  - title: iPhone・iPad・Android に対応
    details: 1 つのコマンドで、Xcode 用と Android Studio 用のプロジェクトを出力します。アプリをビルドして開くコマンドもあります。
    link: /ja/mobile/introduction
  - title: オフラインで開ける
    details: Web アプリのファイルをすべてアプリに入れるので、ネットワークの状態に関係なくすぐに開きます。
    link: /ja/mobile/in-the-app
  - title: 使えるのは許可した機能だけ
    details: カメラなど、アプリが使う機能をあらかじめ指定します。指定していない機能は使えません。
    link: /ja/mobile/api/
---

## ビルドしたアプリを開く

Xcode の入った Mac で実行します。

```sh
bun add -d @okeru/mobile@alpha
bun run build
bunx @okeru/mobile dist --id io.example.app
bunx @okeru/mobile run iphone
```

シミュレーターでアプリが開きます。このパッケージの動作を確認したのは、今のところシミュレーターとエミュレーターだけで、実機では確認していません。詳しくは[動作確認の範囲](introduction.md#動作確認の範囲)を参照してください。
