---
layout: home
title: Web アプリをインストール可能にし、オフラインでも使えるようにする
hero:
  name: '@okeru/pwa'
  text: インストールできて、<wbr>オフラインでも開く
  tagline: どのフレームワークで作った Web アプリにも、ビルドに追加するだけで使えます。サービスワーカーを書く必要はなく、設定なしで動きます。
  actions:
    - theme: brand
      text: はじめる
      link: /ja/pwa/introduction
    - theme: alt
      text: 最初のアプリを作る
      link: /ja/pwa/first-app
    - theme: alt
      text: サンプルアプリを開く
      link: /demo/
      target: _self
features:
  - title: オフラインでも開く
    details: ビルドしたファイルを端末にキャッシュします。API のレスポンスやサーバーがレンダリングしたページは、指定したものだけをキャッシュします。
    link: /ja/pwa/offline
  - title: 更新しても入力が消えない
    details: 開いているページは、開いた時点のバージョンのまま動き続けます。入力中に勝手に再読み込みされることはありません。
    link: /ja/pwa/updates
  - title: インストールボタンとアイコン
    details: ボタンを押すとインストールの確認を表示し、確認を出せないブラウザでは手順を案内します。アイコンは 1 枚の画像から生成します。
    link: /ja/pwa/install-button
  - title: フレームワークを選ばない
    details: Vite（React、Preact、Vue、Svelte）、React Router、TanStack、hono、Next.js、Astro、SvelteKit、Nuxt に対応。変更のたびに実際のアプリでテストしています。
    link: /ja/pwa/frameworks/
  - title: 必要な機能だけを追加
    details: オフライン中の送信、プッシュ通知、ほかのアプリからの共有。どれも数行のコードで、必要なアプリにだけ追加できます。
    link: /ja/pwa/sending
  - title: 設定ミスを見つける
    details: okeru doctor コマンドが、ビルドしたファイルと公開したサイトを診断し、見つかった問題の直し方を表示します。
    link: /ja/pwa/doctor
---

## Vite のアプリに追加する

```sh
bun add -d @okeru/pwa@alpha
```

`public` に、アイコンの画像（`icon.svg`、または 1024x1024 の `icon.png`）を置き、プラグインを追加します。

```ts
// vite.config.ts
import { okeru } from '@okeru/pwa/vite';

export default { plugins: [okeru()] };
```

ビルドすると、アプリをインストールできるようになり、オフラインでも開けるようになります。続きは[インストール](install.md)、Vite 以外での使い方は[フレームワーク](frameworks/index.md)で説明しています。
