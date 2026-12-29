# 使うと言っておくもの

次のものは、アプリが使うと言っておいたときだけ動きます。だれかが画面に入りこんでも、言っていないものは使えません。

```sh
npx @okeru/webview dist --id io.example.app --allow notifications --allow "camera=To show you to the others"
```

| `--allow`       | 画面で使うもの                                     | Mac             | Windows    | Linux                 |
| --------------- | -------------------------------------------------- | --------------- | ---------- | --------------------- |
| `notifications` | `Notification`                                     | 使える          | 使える     | 使える                |
| `clipboard`     | `navigator.clipboard.readText()`。毎回は確かめない | 使える          | 使える     | 使える                |
| `camera`        | `getUserMedia({ video: true })`                    | OS が本人に聞く | 使える     | 使える                |
| `microphone`    | `getUserMedia({ audio: true })`                    | OS が本人に聞く | 使える     | 使える                |
| `screen`        | `getDisplayMedia()`                                | 本人が選ぶ      | 本人が選ぶ | 本人が選ぶ            |
| `location`      | `navigator.geolocation`                            | 使えない        | 使える     | GeoClue があれば      |
| `tray`          | `setTray()`（[トレイ](tray.md)）                   | 使える          | 使える     | AppIndicator があれば |
| `shortcuts`     | `setShortcuts()`                                   | 使える          | 使える     | X11 なら              |
| `login`         | `setOpensAtLogin()`                                | 使える          | 使える     | 使える                |

`=` のあとの文は、Mac がカメラとマイクを使ってよいか聞くときに出ます。使う人の言葉で書いてください。コードからは `pack({ …, allow: { camera: '会議で顔を映すため', notifications: '' } })` です。

Mac 用に hardened runtime で署名するときは、カメラとマイクに `com.apple.security.device.camera` と `com.apple.security.device.audio-input` も要ります。
