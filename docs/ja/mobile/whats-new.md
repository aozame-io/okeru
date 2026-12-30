# 新着情報

`@okeru/mobile` の変更点を新しい順にまとめています。すべてのパッケージは、常に同じバージョン番号で同時にリリースします。ほかのパッケージについては、[@okeru/pwa の新着情報](../pwa/whats-new.md)と [@okeru/webview の新着情報](../webview/whats-new.md)を参照してください。インストールされているバージョンは `bunx @okeru/mobile --version` で確認できます。

## 0.2.0-alpha.1

2026 年 12 月 30 日

`@okeru/mobile` の最初のバージョンです。ビルドした Web アプリを、[iPhone、iPad、Android のアプリ](introduction.md)にします。

- 1 つのコマンドで、Web アプリのファイルをすべて入れた Xcode 用と Android Studio 用のプロジェクトを出力します。`run` で、アプリをビルドして開けます
- ファイルの保存、共有、画面をオンのままにすること、カメラ・マイク・位置情報の利用に、[ブラウザと同じ API](in-the-app.md) を使えます
- 設定は、ほかのパッケージと同じ [`okeru.config.ts`](api/index.md) に書けます

**まだ確認していないもの:** スマートフォンとタブレットの実機、古いバージョンの OS、ストアへの提出。これまでにアプリを開いて確認したのは、iPhone と iPad のシミュレーターと、Android 16 のエミュレーターだけです。すべての項目は[動作確認の範囲](introduction.md#動作確認の範囲)を参照してください。
