# サンプルアプリ

okeru の機能を 1 つずつ取り上げた、小さなアプリです。

スマートフォンで[サンプルアプリ](https://aozame-io.github.io/okeru/demo/)を開いてホーム画面に追加し、機内モードにしてもう一度開いてみてください。それぞれ独立したアプリとしてインストールされます。

| アプリ                                                        | 確認できる機能                                              | コード                                                                   |
| ------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| [メモ](https://aozame-io.github.io/okeru/demo/memo/)          | オフラインでの動作、新しいバージョンを知らせるボタン        | [Svelte](https://github.com/aozame-io/okeru/tree/main/examples/memo)     |
| [タイマー](https://aozame-io.github.io/okeru/demo/timer/)     | ブラウザごとのインストール方法、画面のスリープ防止          | [Vue](https://github.com/aozame-io/okeru/tree/main/examples/timer)       |
| [アルバム](https://aozame-io.github.io/okeru/demo/album/)     | ほかのアプリから共有された写真の受け取り                    | [React](https://github.com/aozame-io/okeru/tree/main/examples/album)     |
| [レシピ](https://aozame-io.github.io/okeru/demo/reader/)      | 一度表示したページをオフラインで開く                        | [Astro](https://github.com/aozame-io/okeru/tree/main/examples/reader)    |
| [家計簿](https://aozame-io.github.io/okeru/demo/budget/)      | 1 つのページで切り替わる 2 つの画面（Najimu を使用）        | [hono/jsx](https://github.com/aozame-io/okeru/tree/main/examples/budget) |
| [やること](https://aozame-io.github.io/okeru/demo/todo/)      | アイコンの数字バッジ（Najimu を使用）                       | [React](https://github.com/aozame-io/okeru/tree/main/examples/todo)      |
| [予定表](https://aozame-io.github.io/okeru/demo/calendar/)    | アイコンの長押しで表示されるショートカット（Najimu を使用） | [Preact](https://github.com/aozame-io/okeru/tree/main/examples/calendar) |
| [実機チェック](https://aozame-io.github.io/okeru/demo/check/) | 手元の端末で動く機能の確認                                  | [hono/jsx](https://github.com/aozame-io/okeru/tree/main/examples/check)  |

[カタログ](https://aozame-io.github.io/okeru/catalog/)では、これらのアプリの部品を 1 つずつ確認できます。新しいバージョンがあるとき、オフラインのとき、iPhone や LINE の中で開いたときなど、手元では再現しにくい状態も表示できます。

どれも静的ファイルだけのアプリで、サーバーは使っていません。そのため、[オフライン中の送信](sending.md)と[通知](notifications.md)は含まれていません。
