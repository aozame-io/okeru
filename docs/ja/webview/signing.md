# 署名

okeru は署名をしません。署名が無いと、ダウンロードしたアプリに Mac と Windows が警告を出すか、開かせません。自分のパソコンでは気づけないので、別のパソコンで試してください。

## 順番

アプリを作るのとインストーラーを作るのを別のコマンドにしてあるのは、間で署名できるようにするためです。

```sh
npx @okeru/webview dist --id io.example.app        # 1. make the app
# 2. sign what is in native
npx @okeru/webview installer native                # 3. make the installer
# 4. sign what is in release. On macOS, notarize it
```

| OS      | 要るもの                                                                                                         |
| ------- | ---------------------------------------------------------------------------------------------------------------- |
| Mac     | Apple の「Developer ID Application」の証明書。`.app` に `codesign` で署名し、`.dmg` を `notarytool` で公証に出す |
| Windows | コードに署名する証明書。`.exe` に `signtool` で署名してからインストーラーを作り、それにも署名する                |
| Linux   | 要らない。ダウンロードした `.deb` は、署名が無くても入る                                                         |

Mac の公証には hardened runtime が要り、それを使うとカメラとマイクが止まります。使うアプリには、`com.apple.security.device.camera` と `com.apple.security.device.audio-input` を付けてください。

本物の証明書で署名したアプリは、まだ試していません。

## `NOTICES.txt` を残す

窓に使っている部品のライセンスです。アプリと一緒に配る必要があります。
