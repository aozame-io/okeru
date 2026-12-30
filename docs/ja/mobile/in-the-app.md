# アプリで使える機能

ページでは、ブラウザと同じ機能を同じ名前の API で使えます。端末の WebView に足りない機能は、アプリが補います。

| ページで使うもの                                 | アプリでの動作                                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `download` 属性の付いたリンク                    | 保存する場所を選ぶ画面を表示する                                                               |
| `<input type="file">`                            | ファイルや写真を選ぶ画面を表示する                                                             |
| `navigator.share()`                              | OS の共有画面を表示する。Android で共有できるのはテキストと URL だけで、ファイルは共有できない |
| `navigator.wakeLock`                             | 画面をオンのままにする                                                                         |
| `getUserMedia()`、`navigator.geolocation`        | [`allow`](api/index.md) に指定してあれば、ユーザーに許可を求める                               |
| `env(safe-area-inset-*)` と `viewport-fit=cover` | iPhone では Safari と同じ。Android では、ページがシステムバーの下に重なることはない            |
| 別のサイトへのリンク、`mailto:`、`tel:`          | 対応するアプリで開く                                                                           |
| Android の戻るボタン                             | 前のページに戻る。最初のページではアプリの外に出る                                             |

`<input type="file">` から写真を撮れるようにする場合は、`allow` に `camera` も指定してください。[まだ動作を確認していない機能](introduction.md#動作確認の範囲)もあります。

## ページのオリジン

ページのオリジンは、iPhone と iPad では `app://localhost`、Android では `https://app.localhost` です。ページからサーバーと通信する場合は、サーバー側で両方のオリジンを許可してください（CORS）。詳しくは[サーバーとの通信](server.md)を参照してください。

Web アプリのファイルはすべてアプリに入っているので、サービスワーカーは使えず、必要もありません。新しいバージョンは、ストアを通じてユーザーに届きます。

## アプリで開いているかを調べる

`appSystem()` は、iPhone と iPad では `'ios'`、Android では `'android'`、ブラウザでは `undefined` を返します。

```ts
import { appSystem } from '@okeru/mobile/page';

if (appSystem() === undefined) console.log('This is a browser');
```

## 対応していない機能

- 通知
- アプリ内課金
- ページと一緒に動く、独自の Swift、Kotlin、Java のコード

これらが必要な場合は [Capacitor](https://capacitorjs.com) を使ってください。
