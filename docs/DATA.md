# 外から来るデータと、値の型の決まり

okeru が外から受け取るデータは、入ってくる所で確かめ、**そのあとは確かめた値と型だけを使う**。考え方は
[soroe の決まり](https://github.com/aozame-io/soroe/blob/main/docs/DATA.md)と同じ。okeru だけの事情は、動く場所で 2 つに分かれること。

| 動く場所                                                 | 確かめ方                                       | 訳                                                                                                                                                     |
| -------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ビルドのとき（`finish()`・プラグイン・コマンド・doctor） | [Valibot](https://valibot.dev/) のモデル       | 束ねて配る。利用者の依存は増えない                                                                                                                     |
| ブラウザ（`startPwa()`・サービスワーカー）               | 手で書いた小さい検証。ブランドは型だけを借りる | Valibot を入れると gzip で約 2.4 KB 増える。小さい方のワーカーは全部で約 5 KB なので、5 割増しになる（2026-12-29 に、いちばん小さいモデル 3 つで計測） |

## 書き方（ビルドのとき）

- **読むのは `packages/core/src/model/read.ts` から。** 文字列は `readJson`、もう値になっているものは `read`。何がいけないかを人に言うなら
  `checked`。`JSON.parse` や `.json()` を直に呼ばない … **lint**
- **文字列と数には、ブランドと最小・最大を付ける。** `packages/core/src/model/text.ts` の `text`・`amount` で作る。Valibot の `string`・`number` は直に使わない … **lint**
- **決まった値にブランドは付けない。** `literal`・`picklist` で書く … レビュー
- 型はモデルから出す（`InferOutput`）。確かめたあとに `as` で見直さない … レビュー
- いくつものモデルが使う名前は `packages/core/src/model/`（アプリの名前や id は `app.ts`、ほかは `names.ts`）、1 つだけが使う名前はそのモデルの横に置く … レビュー
- `packages/pwa`・`webview`・`mobile` は、どれも `packages/core` のモデルを使う。窓だけの名前は `packages/webview/src/model/names.ts` … レビュー

取り違えると不具合になる値は、形が同じでも別の型になっている。

| 型         | 例               | 取り違えやすい相手                                           |
| ---------- | ---------------- | ------------------------------------------------------------ |
| `FilePath` | `a b/index.html` | `FileAddress`（`./a%20b/`）、`DiskPath`                      |
| `Pattern`  | `/api/*`         | ファイルの名前。`OwnPattern` は、アプリの中だけのもの        |
| `Base`     | `/app/`          | 最後の `/` をそろえていない文字列                            |
| `BuildId`  | `23c91a7c5d7e`   | `FileHash`                                                   |
| `Days`     | `30`             | `Seconds`、`Entries`                                         |
| `AppId`    | `io.example.app` | `AppName`（人に見せる名前）、`ProgramName`（ファイルの名前） |

## 書き方（ブラウザ）

- **`JSON.parse` と `.json()` は `packages/core/src/shape.ts` の中だけ。** ほかの所は `tableIn`・`jsonIn` で読み、使う項目を 1 つずつ確かめる … **lint**
- 窓の答えは `packages/webview/src/page/given.ts` で確かめる。形が違えば `TypeError` … レビュー
- 取り違えると不具合になる値には、ここでも型を付ける。`ClientId`（どの画面か）と `BuildId`（どの版か）、`Moment`（時刻）、`FileNumber`（窓が渡したファイル） … レビュー
- 前の版の okeru が書いたものも読む。保存する形と、メッセージの形は変えない（`docs/RELEASE.md`） … レビュー
- 大きさは `tests/finish.test.ts` が見る … **試験**

## 合わないとき

| 値                                                    | どうするか                                                                                                                                               | 読む所                                                           |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 設定（`finish()`・プラグイン・コマンド）              | 止めて、どこを（`` `keep['/api/*'].days` ``）どう直すかを言う                                                                                            | `packages/pwa/src/build/model/options.ts`                        |
| `okeru.config.ts`・`okeru.config.toml`                | 止めて、ファイルの名前と、どこがいけないかを言う。自分の段（`pwa` か `webview`）だけを見る。開発中の Vite では、言うだけで止めない                       | `packages/core/src/configFile.ts`                                |
| 知らない名前の設定                                    | 止めずに教える。書き間違いは、黙っていると「効かない」としか分からない                                                                                   | 同じ                                                             |
| manifest                                              | 合わない所だけを外して教える。ブラウザも黙って外すので、動きは変わらない                                                                                 | `packages/core/src/model/manifest.ts`                            |
| manifest の、okeru が読まない項目                     | そのまま通す。新しいブラウザだけが知っている言葉かもしれない                                                                                             | 同じ                                                             |
| `package.json`                                        | 読めない項目は、無いのと同じ                                                                                                                             | `packages/core/src/model/others.ts`                              |
| Next.js が書いたビルドの記録                          | 止めて、フォルダを言ってもらう                                                                                                                           | 同じ                                                             |
| 窓のアプリの設定（`pack()`・`makeInstaller()`）       | 止めて、どの設定がなぜいけないかを言う。知らない名前の設定は、止めずに教える                                                                             | `packages/webview/src/model/options.ts`                          |
| `okeru.json`                                          | 止めて、アプリを作り直してもらう。別の版が書いたものかもしれない                                                                                         | `packages/webview/src/model/about.ts`                            |
| 署名の秘密（`OKERU_APPLE_…`・`OKERU_WINDOWS_…`）      | 止めて、どの環境変数がいけないかだけを言う。中身は言わない。空は無いのと同じ（GitHub は、無い Secrets を空で渡す）                                       | `packages/webview/src/signing/secrets.ts`                        |
| 更新の鍵（`OKERU_UPDATE_KEY` か `~/.okeru/<id>.pem`） | 止めて、どこの鍵がいけないかだけを言う。中身は言わない。アプリの公開鍵と合わなければ、署名しない                                                         | `packages/webview/src/update/key.ts`                             |
| 更新の知らせとファイル（サーバーから）                | アプリの鍵で署名されていなければ捨てる。別のアプリ・別の OS・今の版以下・大きさの違うものも捨てる。ダウンロードしたあとと、入れ替える直前の 2 回確かめる | `packages/webview/host/src/app/update.rs`                        |
| ワーカーが前に保存したもの                            | 無かったことにして動き続ける。送り待ちは、読めないものだけを飛ばす                                                                                       | `packages/pwa/src/worker/`、`packages/pwa/src/shared/waiting.ts` |
| サーバーからのプッシュ                                | 題名か開く先がいけなければ、コンソールに書いて、通知にしない（Safari も出さない）。ボタンは、いけないものだけを外す                                      | `packages/pwa/src/worker/push.ts`                                |
| `@okeru/pwa/push` に画面が送るもの                    | 400 を返し、`save` を呼ばない。宛先は、知っているプッシュサービスの https だけ（中のネットワークへ送らせないため）。送る前にも、もう一度確かめる         | `packages/pwa/src/push/device.ts`                                |
| 通知の鍵（`OKERU_PUSH_KEY`）                          | 止めて、作り方を言う。中身は言わない                                                                                                                     | `packages/pwa/src/push/key.ts`                                   |
| 画面からのメッセージ                                  | 知らない形は、黙って通り過ぎる。アプリ自身のメッセージかもしれない                                                                                       | `packages/pwa/src/worker/worker.ts`                              |
| 公開中の `sw.js`（doctor）                            | okeru が書いたものではないと言う。別の版の okeru のこともあるので、読む所だけを見る                                                                      | `packages/pwa/src/build/model/buildFile.ts`                      |

上限は、あふれた入力を止めるためのもの。いま使われている長さより十分に大きくする。

## 窓（Rust）

`packages/webview/host` では、serde で読むときに確かめる。合わないものは型にならないので、中のコードはもう確かめない。

- **文字列は `src/names.rs` の `named!` で、名前と長さの上限を付ける。** 形の決まり（`AppId`、フォルダーの外に出ない `EntryName` など）もここに書く … レビュー
- **決まった言葉は enum にする**（`What`、`Role`）。数は、使う所の横に型を置く（`FileNumber`、`Length`） … レビュー
- 画面からの問い合わせが合わなければ、訳を付けて 400 を返す。画面では `TypeError` になる
- OS から文字列で戻ってくるもの（メニューの id、通知の名前）は、作る所と読む所を並べて置き、読んだらすぐ型に戻す（`Chosen`、`notified::Name`）
- **画面と窓のやりとりと `okeru.json` は、TypeScript と Rust の両方に書いてある。** 全部の形を `packages/webview/tests/messages.json` に 1 つずつ置き、`tests/messages.test.ts` と `host/src/messages.rs` が両側から確かめる。片方だけ変えると落ちる … **試験**

## リポジトリの道具

`packages/*/*.ts` も、ビルドのときと同じく Valibot で読む（`packages/webview/cargo.ts` など） … **lint**。`scripts/release.ts` だけは、npm に公開するジョブが
依存を入れないので、`scripts/releaseRead.ts` に手で書く。npm の返事が読めないときは、「まだ出ていない」と読み違えないように、必ず止める。

## 設定を TOML で書く人のエディター

`okeru.config.toml` のための JSON Schema（`dist/config.schema.json`）は、`packages/config/schema.ts` が、読むときに使うモデルから作る。設定を足すときは、
今までどおり `model/options.ts` と `options.ts` に書けばよい。説明は `options.ts` のコメントから取る。

- **形は `check` より `regex` で書く。** `check` の中身は JSON Schema に出せず、エディターでは分からない（読むときには止まる） … レビュー
- 2 つの形を取るものは `model/either.ts` の `either` で書く。`lazy` をじかに使うと、片方の形しかエディターに伝わらない … レビュー
- 手で書いた型とモデルがずれていないこと、エディターと読む所が同じものを止めることは、`packages/config/tests/schema.test.ts` が見る … **試験**

## 使う人に見せない

配る型（`dist/*.d.ts`）には、ブランドも Valibot の型も出さない。設定の型は、どのパッケージも `options.ts` に手で書いたふつうの型で、モデルは別のファイルにある。
配る型から Valibot に辿れると、`packages/core/build/publishedTypes.ts` が落とす。

## 中まで見ないもの

Vite・Nuxt・SvelteKit がプラグインに渡すもの（設定の入れ物や、呼び返す関数）は、データではなくコードの約束なので、型だけを書いてある。
`addToWorker` のコードは、文法だけを見る。
