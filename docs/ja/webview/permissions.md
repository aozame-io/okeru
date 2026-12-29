# 権限の指定

次の機能は、アプリで使うことを作成時に指定した場合だけ動作します。悪意のあるコードがアプリのページに入り込んだ場合も、指定していない機能は使えません。

```sh
bunx @okeru/webview dist --id io.example.app --allow notifications --allow "camera=To show you to the others"
```

| `--allow` の値  | ページで使う API                                              | macOS                  | Windows            | Linux               |
| --------------- | ------------------------------------------------------------- | ---------------------- | ------------------ | ------------------- |
| `notifications` | `Notification`                                                | 対応                   | 対応               | 対応                |
| `clipboard`     | `navigator.clipboard.readText()`。確認なしで読み取れる        | 対応                   | 対応               | 対応                |
| `camera`        | `getUserMedia({ video: true })`                               | ユーザーに許可を求める | 対応               | 対応                |
| `microphone`    | `getUserMedia({ audio: true })`                               | ユーザーに許可を求める | 対応               | 対応                |
| `screen`        | `getDisplayMedia()`                                           | ユーザーが選択する     | ユーザーが選択する | ユーザーが選択する  |
| `location`      | `navigator.geolocation`                                       | 非対応                 | 対応               | GeoClue が必要      |
| `tray`          | `setTray()`（[トレイ](tray.md)）                              | 対応                   | 対応               | AppIndicator が必要 |
| `shortcuts`     | `setShortcuts()`                                              | 対応                   | 対応               | X11 のみ対応        |
| `paste`         | `pasteIntoOtherApp()`（[ほかのアプリへの貼り付け](paste.md)） | ユーザーの許可が必要   | 対応               | X11 のみ対応        |
| `login`         | `setOpensAtLogin()`                                           | 対応                   | 対応               | 対応                |

`=` のあとの文は、macOS がカメラやマイクの許可を求めるときに表示されます。ほかの機能には必要ありません。[okeru.config.ts](api/config.md) やコードで指定する場合は、`allow: { camera: '会議で顔を映すため', notifications: '' }` のように書きます。

`--sign` を付けて[署名](signing.md)すると、カメラとマイクに必要な macOS のエンタイトルメントも追加されます。

## OS の設定画面を開く

ユーザーが一度許可しないと、ほとんどの場合、OS の確認画面はもう表示されません。あとから許可できるように、設定画面を開くボタンを用意してください。

```ts
import { openSettings } from '@okeru/webview/page';

const button = document.querySelector('button');
button?.addEventListener('click', () => openSettings('camera'));
```

引数には、次の表の値のうち、アプリの作成時に `--allow` で指定したものを渡します。指定していない値を渡すと、`NotAllowedError` で失敗します。「非対応」の OS では何も開かず、`false` を返します。

| 値                                               | macOS  | Windows | Linux  |
| ------------------------------------------------ | ------ | ------- | ------ |
| `camera`、`microphone`、`notifications`、`login` | 対応   | 対応    | 非対応 |
| `location`                                       | 非対応 | 対応    | 非対応 |
| `screen`、`paste`                                | 対応   | 非対応  | 非対応 |

アプリから設定をオンにすることはできません。ユーザーがアプリに戻ったときに、ページの `focus` イベントで許可の状態を確認し直してください。ほかのアプリへの貼り付けの許可を初めて求めるときは、[`askToPaste()`](paste.md#macos-で許可を求める) を使います。画面共有を許可したあとは、macOS がアプリの再起動を求めることがあります。
