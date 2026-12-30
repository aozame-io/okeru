# 開発とデバッグ

スマートフォン向けの開発モードはまだありません。ページを変更しても、開いているアプリには自動で反映されません。ページはブラウザで開発し、端末に固有の動作をアプリで確認してください。

## ブラウザで確認する

`bun run dev` を実行し、開発者ツールでスマートフォン向けの表示に切り替えます。ほとんどの部分はアプリと同じように動きます。次の点は動作が異なるため、アプリで確認してください。

- カメラ、マイク、位置情報。アプリでは [`allow`](api/index.md) の指定が必要です
- ファイルの保存、共有、別のサイトへのリンク
- サーバーとの通信。アプリでは[オリジンが変わります](server.md)
- 画面の端にあるシステムバー、キーボード、Android の戻るボタン

## アプリで確認する

ID を [okeru.config.ts](api/index.md) に書き、コマンドを `package.json` にまとめます。

```json
{
  "scripts": {
    "build": "vite build",
    "iphone": "bun run build && okeru-mobile && okeru-mobile run iphone",
    "android": "bun run build && okeru-mobile && okeru-mobile run android"
  }
}
```

`bun run iphone` を実行すると、すべてをビルドしてアプリを開き直します。アプリに保存したデータは残ります。

## ページを調べる

`run` で開いたアプリでは、コンソール、通信、要素を調べられます。

- **iPhone と iPad**（iOS 16.4 以降）: Mac で Safari を開き、「開発」メニューからシミュレーターを選びます。「開発」メニューは、Safari の設定の「詳細」で有効にすると表示されます
- **Android**: パソコンの Chrome で `chrome://inspect` を開き、アプリの下に表示される **Inspect** を選びます

ストア向けにビルドしたアプリでは、これらの機能は使えません。

## 自分のスマートフォンで開く

- **iPhone**: Xcode で `mobile/ios/App.xcodeproj` を開き、チームと端末を選んで実行します。`run iphone` で開けるのはシミュレーターだけです
- **Android**: 端末で USB デバッグを有効にし、パソコンに接続して `run android` を実行します。複数の端末がある場合は、`adb devices` で表示される名前を `--on` に指定します

okeru 自体は、[まだ実機で動作を確認していません](introduction.md#動作確認の範囲)。
