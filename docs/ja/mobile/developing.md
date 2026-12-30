# 開発とデバッグ

Vite を使うと、作成中のページをアプリに表示しながら開発できます。

```sh
bunx @okeru/mobile dev iphone
bunx @okeru/mobile dev ipad
bunx @okeru/mobile dev android
```

このコマンドは、現在のフォルダーの Vite を起動し、アプリを一度だけビルドして、[`run`](api/index.md#run) と同じシミュレーターや端末で開きます。ファイルを保存すると、ブラウザで開発するときと同じように、変更がすぐに反映されます。Vite が対応している変更では、ページの状態も保たれます。終了するには Ctrl+C を押します。

アプリの ID は、[okeru.config.ts](api/index.md) か `--id` で指定します。自分の Android 端末で使う場合は、USB で接続します。ネットワークは必要ありません。自分の iPhone では、`dev` はまだ使えません。

## 完成したアプリとの違い

- ID の末尾に `.dev` が付き、別のアプリとして扱われます。保存したデータは完成したアプリと共有されず、1 台の端末に両方を入れられます。終了したあともアプリは端末に残りますが、`dev` を実行していないとページは表示されません
- 名前、アイコン、`allow` は、アプリをビルドするときに読み込みます。変更したら、コマンドを実行し直してください
- `server.proxy` など、Vite のサーバーだけが返す応答は、完成したアプリでは使えません。Android では、ページが送る本文がサーバーに届かないため、`GET` のリクエストだけが使えます。[自分のサーバーの完全な URL](server.md) を指定して呼び出してください
- ページに Content Security Policy がある場合は、Vite に必要な分だけ緩和します。ストアに提出する前に、完成したアプリでも動作を確認してください
- Vite の `server.host`、`server.port`、`server.open` は使われません。`server.https` を指定するとエラーになります

完成したアプリに、開発用のサーバーの情報は含まれません。`bunx @okeru/mobile` が、サーバーの情報をプロジェクトに書き込むことはありません。

## ブラウザで確認する

Vite を使わない場合や、端末に固有の動作に関わらない作業では、ブラウザで十分です。`bun run dev` を実行し、開発者ツールでスマートフォン向けの表示に切り替えます。ほとんどの部分はアプリと同じように動きます。次の点は動作が異なるため、アプリで確認してください。

- カメラ、マイク、位置情報。アプリでは [`allow`](api/index.md) の指定が必要です
- ファイルの保存、共有、別のサイトへのリンク
- サーバーとの通信。アプリでは[オリジンが変わります](server.md)
- 画面の端にあるシステムバー、キーボード、Android の戻るボタン

## 完成したアプリで確認する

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

`dev` や `run` で開いたアプリでは、コンソール、通信、要素を調べられます。

- **iPhone と iPad**（iOS 16.4 以降）: Mac で Safari を開き、「開発」メニューからシミュレーターを選びます。「開発」メニューは、Safari の設定の「詳細」で有効にすると表示されます
- **Android**: パソコンの Chrome で `chrome://inspect` を開き、アプリの下に表示される **Inspect** を選びます

ストア向けにビルドしたアプリでは、これらの機能は使えません。

## 自分のスマートフォンで開く

- **iPhone**: Xcode で `mobile/ios/App.xcodeproj` を開き、チームと端末を選んで実行します。`run iphone` と `dev iphone` で開けるのは、シミュレーターだけです
- **Android**: 端末で USB デバッグを有効にし、パソコンに接続して `run android` か `dev android` を実行します。複数の端末がある場合は、`adb devices` で表示される名前を `--on` に指定します

okeru 自体は、[まだ実機で動作を確認していません](introduction.md#動作確認の範囲)。
