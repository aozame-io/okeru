# 権限の指定

次の機能は、アプリで使うことを作成時に指定した場合だけ動作します。悪意のあるコードがアプリのページに入り込んだ場合も、指定していない機能は使えません。

```sh
bunx @okeru/webview dist --id io.example.app --allow notifications --allow "camera=To show you to the others"
```

| `--allow` の値  | ページで使う API                                                                                                                           | macOS                          | Windows              | Linux                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ | -------------------- | ------------------------------- |
| `notifications` | `notify()`（[通知](notifications.md)）、`Notification`                                                                                     | 対応                           | 対応                 | 対応                            |
| `clipboard`     | `navigator.clipboard.readText()`。確認なしで読み取れる                                                                                     | 対応                           | 対応                 | 対応                            |
| `files`         | `@okeru/webview/files`（[パスを指定したファイル操作](disk.md)）                                                                            | 一部のフォルダーで許可を求める | 対応                 | 対応                            |
| `camera`        | `getUserMedia({ video: true })`                                                                                                            | ユーザーに許可を求める         | 対応                 | 対応                            |
| `microphone`    | `getUserMedia({ audio: true })`                                                                                                            | ユーザーに許可を求める         | 対応                 | 対応                            |
| `screen`        | `getDisplayMedia()`                                                                                                                        | ユーザーが選択する             | ユーザーが選択する   | ユーザーが選択する              |
| `location`      | `navigator.geolocation`                                                                                                                    | 非対応                         | 対応                 | GeoClue が必要                  |
| `network`       | `networkDevices()`（[つながっている機器](devices.md)）                                                                                     | ユーザーに許可を求める         | 対応                 | Avahi が必要                    |
| `tray`          | `setTray()`（[トレイ](tray.md)）                                                                                                           | 対応                           | 対応                 | AppIndicator が必要             |
| `usb`           | `usbDevices()`（[USB の機器](devices.md#usb-の機器)）                                                                                      | 対応                           | 対応                 | 対応                            |
| `bluetooth`     | `bluetoothDevices()`（[Bluetooth の機器](devices.md#bluetooth-の機器)）                                                                    | ユーザーに許可を求める         | 対応                 | BlueZ が必要                    |
| `shortcuts`     | `setShortcuts()`、`checkShortcut()`                                                                                                        | 対応                           | 対応                 | X11 のみ対応                    |
| `top`           | `setAlwaysOnTop()`（[ウィンドウとアイコンの表示](window-and-icon.md)）                                                                     | 対応                           | 対応                 | X11 のみ対応                    |
| `badge`         | `navigator.setAppBadge()`、`setProgress()`（[ウィンドウとアイコンの表示](window-and-icon.md#アイコンの数字と進み具合)）                    | 対応                           | 対応                 | Ubuntu、Plasma など             |
| `transparent`   | CSS の透明な背景（[ウィンドウとアイコンの表示](window-and-icon.md#透明なウィンドウ)）                                                      | 対応                           | 対応                 | コンポジターが必要              |
| `login`         | `setOpensAtLogin()`                                                                                                                        | 対応                           | 対応                 | 対応                            |
| `threads`       | `SharedArrayBuffer`。[複数スレッドの WebAssembly](wasm.md) で使う                                                                          | 対応                           | 対応                 | 対応                            |
| `device`        | `deviceInfo()`（[パソコンの情報](computer.md)）                                                                                            | 対応                           | 対応                 | 対応                            |
| `load`          | `systemLoad()`、`onSystemLoad()`                                                                                                           | 対応                           | 対応                 | 対応                            |
| `apps`          | `openApps()`                                                                                                                               | 対応                           | 対応                 | X11 に対応。Wayland は一部のみ  |
| `awake`         | `preventSleep()`（[スリープの防止](awake.md)）                                                                                             | 対応                           | 対応                 | GNOME や KDE などで対応         |
| `paste`         | `pasteIntoOtherApp()`（[ほかのアプリへの貼り付け](paste.md)）                                                                              | ユーザーの許可が必要           | 対応                 | X11 のみ対応                    |
| `power`         | `powerInfo()`、`onPowerChanged()`、`onSleepChanged()`（[バッテリーとスリープの検知](power.md)）                                            | 対応                           | 対応                 | スリープの検知は systemd が必要 |
| `idle`          | `idleTime()`（[離席の検知](power.md#離席)）                                                                                                | 対応                           | 対応                 | GNOME と X11 に対応             |
| `secrets`       | `getSecret()`、`setSecret()`（[パスワードやトークンの保存](secrets.md)）                                                                   | 対応                           | 対応                 | キーリングが必要                |
| `identity`      | `verifyPerson()`（[本人確認](verify.md)）                                                                                                  | 対応                           | Windows Hello が必要 | 非対応                          |
| `any-command`   | `runCommand()`、`openTerminal()` など（[コマンドの実行とターミナル](commands.md)）。**ページからパソコンのあらゆる操作ができるようになる** | 対応                           | 対応                 | 対応                            |

カメラ・マイク・画面の使い方は[録画と録音](recording.md)を参照してください。

`=` のあとの文は、macOS がカメラ、マイク、ローカルネットワーク、Bluetooth、フォルダーへのアクセスの許可を求めるときに表示されます。[okeru.config.ts](api/config.md) やコードで指定する場合は、`allow: { camera: '会議で顔を映すため', notifications: true }` のように書きます。理由の要らない機能には `true` を指定します。カメラなど、macOS がユーザーに許可を求める機能には理由を書いてください。`true` にするとアプリ名と `camera` のような単語だけが表示されるため、Mac でのビルド時に警告します。理由は[言語ごとに指定](languages.md)できます。

`--sign` を付けて[署名](signing.md)すると、カメラとマイクに必要な macOS のエンタイトルメントも追加されます。

通信できるサーバーは、`--allow` ではなく `--connect` で指定します。詳しくは[通信先の指定](connect.md)を参照してください。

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
