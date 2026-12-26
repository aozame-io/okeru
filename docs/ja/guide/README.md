# ガイド

okeru が初めてなら、[最初のアプリ](first-app.md)から始めてください。数分で、つながらなくても開くアプリができます。すでにあるプロジェクトに入れるときは、[フレームワーク別の入れ方](frameworks.md)へ。

## やりたいことから探す

| やりたいこと                                       | ページ                                   |
| -------------------------------------------------- | ---------------------------------------- |
| つながらないときに何が出るかを決める               | [オフライン](offline.md)                 |
| 新しい版が出たことを知らせる                       | [更新](updates.md)                       |
| インストールのボタン、アイコン、名前、色を用意する | [インストール](installing.md)            |
| ログインのあるアプリで使う                         | [ログイン](signing-in.md)                |
| つながらなくても送信できるようにする               | [あとで送る](sending.md)                 |
| 通知を送る                                         | [通知](notifications.md)                 |
| ほかのアプリからの共有や、ファイルを受け取る       | [共有とファイル](sharing.md)             |
| ブラウザから入れずに、自分の窓で開くアプリにする   | [自分の窓](window.md)                    |
| 動かない理由を調べる、okeru を外す                 | [うまく動かないとき](troubleshooting.md) |
| 設定や関数を調べる                                 | [設定と関数の一覧](reference.md)         |

> [!CAUTION]
> 使う人に迷惑がかかるのに、エラーが出ない間違いが 3 つあります。公開する前に読んでください。
>
> - ログアウトしても、本人だけの情報が端末に残る: [ログイン](signing-in.md)
> - 同じものが 2 回届く: [あとで送る](sending.md#同じものが-2-回届くことがある)
> - ログアウトそのものが「あとで送る」に回る: [あとで送る](sending.md#送り先は-1-つずつ書く)

## アプリで見る

スマートフォンで[サンプルアプリ](https://aozame-io.github.io/okeru/demo/)を開き、ホーム画面に追加して、機内モードでもう一度開いてみてください。コードは [examples](https://github.com/aozame-io/okeru/tree/main/examples) にあります。

| アプリ                                                                      | 作り     | 見られるもの                                     |
| --------------------------------------------------------------------------- | -------- | ------------------------------------------------ |
| [メモ](https://github.com/aozame-io/okeru/tree/main/examples/memo)          | Svelte   | つながらなくても使える、新しい版を知らせるボタン |
| [タイマー](https://github.com/aozame-io/okeru/tree/main/examples/timer)     | Vue      | ブラウザごとの入れ方、画面を点けたままにする     |
| [アルバム](https://github.com/aozame-io/okeru/tree/main/examples/album)     | React    | ほかのアプリから共有された写真                   |
| [レシピ](https://github.com/aozame-io/okeru/tree/main/examples/reader)      | Astro    | 一度見たら、また開けるページ                     |
| [家計簿](https://github.com/aozame-io/okeru/tree/main/examples/budget)      | hono/jsx | 1 つのページの中の 2 画面（Najimu）              |
| [やること](https://github.com/aozame-io/okeru/tree/main/examples/todo)      | React    | アイコンに残りの数を出す（Najimu）               |
| [予定表](https://github.com/aozame-io/okeru/tree/main/examples/calendar)    | Preact   | アイコンの長押しから予定を足す（Najimu）         |
| [実機チェック](https://github.com/aozame-io/okeru/tree/main/examples/check) | hono/jsx | 手元の端末で何が動くかを順に試す                 |

## 確かめてあること

変更のたびに、サービスワーカーは Chromium・WebKit・Firefox で、フレームワーク（Vite の React・Preact・Vue・Svelte、hono、Next.js、Astro、SvelteKit、Nuxt）は Chromium で動かしています。このガイドのコードも、変更のたびに okeru の型と照らし合わせています。

**まだ確かめていないこと:** iPhone の実機、Android の実機の共有メニュー、Google・Apple・Mozilla のサーバーを通って届く通知、Vercel での公開。関係するページには、その場所にも書いてあります。
