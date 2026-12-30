# はじめに

`@okeru/mobile` は、ビルドした Web アプリを、iPhone、iPad、Android のアプリにします。Web アプリのファイルをすべて入れた、Xcode 用と Android Studio 用の小さなプロジェクトを出力します。ページの表示には、端末に標準で入っている WebView を使います。

ブラウザで使ってもらえば十分なアプリには、このパッケージは必要ありません。[`@okeru/pwa`](../pwa/index.md) を使えば、スマートフォンでもブラウザからアプリをインストールでき、新しいバージョンも自動で届きます。`@okeru/mobile` は、App Store や Google Play でアプリを公開したい場合に使います。パソコン向けのアプリには [`@okeru/webview`](../webview/index.md) があります。

> [!WARNING]
> 新しいパッケージのため、実機ではまだ動作を確認していません。採用する前に、[動作確認の範囲](#動作確認の範囲)を確認してください。

## 必要な環境

- Bun、または Node 22.12 以降
- `index.html` のあるフォルダーを出力し、`/` での配信を前提としたビルド（Vite では `base: '/'`）
- アイコンの画像。`icon.svg`、または 1024x1024 の正方形の `icon.png` を、`public`（SvelteKit では `static`）に置きます。このサイズは App Store で必要になります。別の場所の画像は、[設定](api/index.md)で指定できます
- iPhone と iPad のアプリを作る場合は、[Xcode](https://developer.apple.com/xcode/) の入った Mac
- Android のアプリを作る場合は、[Android Studio](https://developer.android.com/studio)。パソコンの OS は問いません

作ったアプリは、iOS と iPadOS は 16 以降、Android は 8 以降を対象にしています。

## プロジェクトを作る

```sh
bun add -d @okeru/mobile@alpha
bun run build
bunx @okeru/mobile --id io.example.app
```

ビルドの出力フォルダー（`dist`、`build`、`out` など）は自動で検出します。別のフォルダーを使う場合は、`bunx @okeru/mobile www --id io.example.app` のように先頭に書きます。アプリの名前には、ページの `<title>` を使います。フォルダーに `manifest.webmanifest` があれば、名前、色、アイコンをそこから読み取ります。`--id` には、ほかのアプリと重複しない ID を指定します。ストアに公開したあとは変更できません。

プロジェクトは `mobile` に出力されます。

| フォルダー                 | 対象         | 開くツール     |
| -------------------------- | ------------ | -------------- |
| `mobile/ios/App.xcodeproj` | iPhone・iPad | Xcode          |
| `mobile/android`           | Android      | Android Studio |

`mobile` の中身は、コマンドを実行するたびに作り直されます。中のファイルは編集せず、git の管理からも外してください。

## アプリを開く

```sh
bunx @okeru/mobile run iphone
bunx @okeru/mobile run ipad
bunx @okeru/mobile run android
```

プロジェクトをビルドして、アプリを開きます。`iphone` と `ipad` ではシミュレーターが開きます。`android` では、起動中のエミュレーターか、USB デバッグを有効にして接続した端末が必要です。

Web アプリを変更したら、ビルドし、プロジェクトを作り直してから、もう一度実行してください。一連の流れは[最初のアプリ](first-app.md)、ページの調べ方は[開発とデバッグ](developing.md)で説明しています。

## 動作確認の範囲

iPhone 17 と iPad (A16) のシミュレーター（どちらも iOS 26.5）と、Android 16 のエミュレーターで、小さなアプリを作って開き、次の項目を確認しています。

- アプリ内のファイルを読み込めること。保存したデータが、開き直したあとも残っていること
- 画面をオンのままにできること。ダークモードかどうかを取得できること
- ページ内に表示した別のサイトのページからは、アプリがページに提供する機能を使えないこと
- [`dev`](developing.md) で Vite のページを表示し、保存した変更がすぐに反映されること。自分の iPhone や iPad で開く手順は、実機の代わりにシミュレーターを使って確認しているため、Apple の署名は含みません
- [`signInAt()`](signing-in.md) でアプリの上にページを開き、最後のリンクでアプリに戻ること（サービスの代わりに、試験用の小さなサーバーを使用）
- ストアに公開するときの形式でビルドできること。ストア用の署名はしていません
- Android では、ファイルの保存、`confirm()` への応答、カメラの許可、戻るボタンで前のページに戻ること、別のサイトへのリンクでブラウザが開くこと

**まだ確認していないもの:** スマートフォンとタブレットの実機、古いバージョンの OS、ストアへの提出、`navigator.share()` の共有画面、`navigator.geolocation`、`<input type="file">` でのファイルの選択、Windows での `run android`。
