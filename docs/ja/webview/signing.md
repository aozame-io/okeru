# 署名

okeru はアプリに署名しません。署名されていないアプリをダウンロードして開くと、macOS と Windows では警告が表示されるか、開くことができません。アプリを作成したパソコンではこの問題に気付けないので、別のパソコンで試してください。

## 署名の手順

アプリの作成とインストーラーの作成は、その間に署名できるよう、別々のコマンドになっています。

```sh
bunx @okeru/webview dist --id io.example.app        # 1. make the app
# 2. sign what is in native
bunx @okeru/webview installer native                # 3. make the installer
# 4. sign what is in release. On macOS, notarize it
```

| OS      | 必要なものと手順                                                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | Apple の「Developer ID Application」証明書が必要。`codesign` で `.app` に署名し、そのあと `notarytool` で `.dmg` の公証を受ける |
| Windows | コード署名証明書が必要。`signtool` で `.exe` に署名してからインストーラーを作成し、インストーラーにも署名する                   |
| Linux   | 不要。ダウンロードした `.deb` は、署名がなくてもインストールできる                                                              |

macOS の公証には Hardened Runtime が必要で、有効にするとカメラとマイクが使えなくなります。カメラやマイクを使うアプリには、エンタイトルメント `com.apple.security.device.camera` と `com.apple.security.device.audio-input` を追加してください。

[独自のプログラム（ヘルパー）](helper.md)を同梱した場合は、先にヘルパーに署名し、そのあとでアプリに署名します。macOS では `Contents/MacOS/<name>-helper` にあり、ヘルパーにも Hardened Runtime が必要です。Bun で作ったヘルパーには、さらに[専用のエンタイトルメント](https://bun.com/docs/bundler/executables)が必要です。Windows では `<name>-helper.exe` です。

実際の証明書で署名したアプリの動作は、まだ確認していません。

## `NOTICES.txt` を削除しない

`NOTICES.txt` には、ウィンドウを表示するプログラムに使われているソフトウェアのライセンスが記載されています。アプリと一緒に配布する必要があります。
