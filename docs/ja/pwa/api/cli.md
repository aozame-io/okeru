# コマンド

```text
okeru [folder] [options]
okeru clean [folder]
okeru doctor [folder or address]
```

`npx okeru` か `bunx okeru` で動かします。`package.json` の scripts の中では、名前だけで動きます。`npx okeru` を使うには、プロジェクトに `@okeru/pwa` が入っている必要があります。

| コマンド                           | 働き                                                                                                                         |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `okeru [folder]`                   | ビルドを仕上げる。フォルダを書かなければ、ビルドされたものを探す                                                             |
| `okeru clean [folder]`             | サービスワーカーと okeru が残したものを片づける `sw.js` を書き出す。フォルダを書かなければ、開発用に `static` か `public` へ |
| `okeru doctor [folder or address]` | まちがいを探して、直し方を言う。何も書き換えない（[okeru doctor](../doctor.md)）                                             |

## 設定

| 設定                         | 働き                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `--offline <page>`           | [残していないアドレス](../offline.md)で出すページ                                                             |
| `--pages <address=page>`     | [ファイルの無いアドレス](../offline.md#アドレスごとにページを選ぶ)で出すページ。`'/boards/*=index.html'` など |
| `--ignore <address>`         | サービスワーカーが[触らないアドレス](../offline.md#サービスワーカーが触らないアドレス)。`'/api/*'` など       |
| `--needs <files>`            | 最初から残す[大きいファイル](../big-files.md)。`'/*.wasm'` など                                               |
| `--icon <picture>`           | [アイコン](../name-and-icon.md#アイコン)の元になる画像（`icon.png`）                                          |
| `--splash`                   | iPhone と iPad がアプリを開く間に出す画面を作る                                                               |
| `--base <address>`           | フォルダが配られるアドレス（`/`）                                                                             |
| `--worker <file>`            | サービスワーカーの名前（`sw.js`）                                                                             |
| `--also <address=folder>`    | 一緒に配られる、ほかのフォルダ                                                                                |
| `--visited <page>`           | 一度見たらまた開ける[サーバーのページ](../server-pages.md)                                                    |
| `--visited-signed-in <page>` | 同じことを、[本人だけのページ](../signing-in.md)で                                                            |
| `--keep <address=how>`       | 残しておく[返事](../api-answers.md)。`'/api/*=network-first'` など                                            |
| `--resend <address>`         | つながるまで待って[あとで送る](../sending.md)送り先                                                           |
| `--add-to-worker <file>`     | サービスワーカーに足す[自分のスクリプト](../worker-code.md)                                                   |
| `--help`、`--version`        | この一覧を出す、版を出す                                                                                      |

`--offline`・`--pages`・`--ignore`・`--needs`・`--also`・`--visited`・`--visited-signed-in`・`--keep`・`--resend` は、何回でも書けます。`okeru doctor` に渡せるのは、`--also` と `--worker` だけです。

`*` の入ったものは引用符で囲んでください。囲まないと、シェルがファイルの名前に置き換えます。

## どのフォルダを見つけるか

Next.js がビルドしたものがあれば、それです。無ければ、`dist/client`・`build/client`・`.output/public`・`dist`・`build`・`out` を探します。後ろの 3 つは、中に `index.html` があるときだけです。2 つ以上見つかると、止まって名前をたずねます。

## 終わり方

うまくいけば終了コードは 0、間違いがあれば 1 です。警告では変わりません。
