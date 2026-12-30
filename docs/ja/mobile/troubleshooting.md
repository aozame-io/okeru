# トラブルシューティング

## プロジェクトが作成されません

| メッセージ                                  | 対処方法                                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `there is no built app here`                | 先にビルドする。出力フォルダーの名前が `dist`、`build`、`out` 以外の場合は、フォルダーを指定する |
| `there is no folder …`                      | フォルダーやコマンドの名前を書き間違えているか、アプリをまだビルドしていない                     |
| `… has no index.html`                       | ビルドの出力フォルダーを指定する                                                                 |
| `--id is missing`                           | `--id io.example.app` のように ID を指定するか、[okeru.config.ts](api/index.md) に `id` を書く   |
| `Android does not take the id …`            | ドットで区切った各部分を、英字で始める                                                           |
| `the app has no name`                       | `index.html` に `<title>` を書く                                                                 |
| `the app has no icon`                       | `icon.svg`、または 1024x1024 の正方形の `icon.png` を `public`（SvelteKit では `static`）に置く  |
| `… has other things in it`                  | `--out` に、okeru が作成したものではないフォルダーを指定している。別の新しいフォルダーを指定する |
| `the version … is too high for Google Play` | [`build`](api/index.md) に番号を指定する                                                         |

## アプリが開きません

| メッセージ                                            | 対処方法                                                                                |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `there is no app in …`                                | `run` の前に、プロジェクトを作成する                                                    |
| `the app in … was not made for …`                     | `--for` にその端末を指定するか、`--for` を省略する                                      |
| `apps for iPhone and iPad can be built only on a Mac` | Xcode の入った Mac を使う。Android のアプリは、どの OS でもビルドできる                 |
| `Xcode is needed, and was not found`                  | App Store から Xcode をインストールし、一度起動する                                     |
| `there is no simulator …`                             | Xcode の Window > Devices and Simulators で追加する                                     |
| `the SDK of Android is needed, and was not found`     | Android Studio をインストールして一度起動するか、`ANDROID_HOME` に SDK の場所を指定する |
| `there is no Android phone or emulator`               | Android Studio でエミュレーターを起動するか、USB デバッグを有効にした端末を接続する     |

## 画面に何も表示されません

- `/my-app/` のようなサブフォルダーで配信する設定でビルドしている可能性があります。`/` で配信する設定（Vite では `base: '/'`）に変更してください
- スクリプトのエラーで止まっている可能性があります。[ページを調べる](developing.md#ページを調べる)の方法で、コンソールを確認してください
- `bunx vite preview` で動かないものは、アプリでも動きません

## 変更前のページが表示されます

`run` は、`mobile` にあるプロジェクトをビルドするだけです。ページを変更したら、先にページをビルドし、プロジェクトを作り直してください。[1 つのスクリプト](developing.md#完成したアプリで確認する)にまとめられます。

## サーバーとの通信に失敗します

多くの場合、サーバーがアプリからの通信を許可していないか、URL が `/` や `http://` で始まっています。[サーバーとの通信](server.md)を参照してください。

## カメラ、マイク、位置情報を使えません

[`allow`](api/index.md) に指定し、プロジェクトを作り直してください。ユーザーが以前に許可しなかった場合は、端末の設定で変更してもらう必要があります。シミュレーターでは、アプリを削除すると、もう一度確認されます。

## Xcode や Android Studio での変更が消えました

`mobile` は、コマンドを実行するたびに作り直されます。[設定](api/index.md)にない変更は残せません。プロジェクトを直接編集する必要があるアプリには、[Capacitor](https://capacitorjs.com) を使ってください。

## 同じビルドを Web サイトにも使えますか？

使えます。アプリの中ではサービスワーカーは動かず、[`@okeru/pwa`](../pwa/index.md) がインストールを勧めることもありません。どちらで開いているかは [`appSystem()`](in-the-app.md#アプリで開いているかを調べる) で区別できます。[サーバー](server.md)の URL だけは、変える必要がある場合があります。

## 更新にはストアでの公開が必要ですか？

必要です。ページはすべてアプリに入っているため、変更するたびに[新しいバージョン](stores.md#新しいバージョンを出す)を公開します。
