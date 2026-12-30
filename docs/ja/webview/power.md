# バッテリー、スリープ、離席の検知

バッテリー駆動中は処理を減らす、スリープの前に保存する、席を離れている間はロックするといったことができます。

```sh
bunx @okeru/webview dist --id io.example.app --allow power --allow idle
```

## バッテリー

```ts
import { onPowerChanged } from '@okeru/webview/page';

const stop = onPowerChanged(({ battery, isPluggedIn }) => {
  const isLow = battery !== undefined && battery < 0.2 && !isPluggedIn;
  document.body.classList.toggle('saves-power', isLow);
});
```

渡した関数は、最初に 1 回呼び出され、その後は状態が変わるたびに呼び出されます。`stop()` を呼び出すと終了します。1 回だけ取得する場合は、`await powerInfo()` を使います。

| 名前          | 内容                                                                                                     |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| `battery`     | 残量。0 から 1 までの数値で、42% なら `0.42`。デスクトップパソコンなど、バッテリーがなければ `undefined` |
| `isCharging`  | 充電中かどうか。満充電のときは `false`                                                                   |
| `isPluggedIn` | 電源に接続されているかどうか。バッテリーがなければ `true`                                                |

状態は 10 秒ごとに確認します。`onPowerChanged(listener, { every: 60_000 })` のように指定すると、1 分ごとになります。

## スリープ

```ts
import { onSleepChanged } from '@okeru/webview/page';

const stop = onSleepChanged((state) => {
  if (state === 'sleep') localStorage.setItem('slept-at', String(Date.now()));
  else location.reload();
});
```

- スリープの直前に `'sleep'`、復帰したあとに `'wake'` が渡されます
- パソコンは、ページの処理が終わるのを待たずにスリープします。下書きの保存のような短い処理はたいてい間に合いますが、保証はありません。大切なデータは、普段からこまめに保存してください。間に合わなかった処理は、復帰後に続行されます
- 復帰した直後は、ネットワークにつながるまで数秒かかることがあります
- スリープ自体を防ぐ方法は、[スリープの防止](awake.md)を参照してください
- Linux では、systemd または elogind が必要です。ない環境では、何も通知されません

## 離席

`idleTime()` は、キーボードやマウスが操作されていない時間を秒数で返します。ほかのアプリでの操作も含みます。

```ts
import { idleTime } from '@okeru/webview/page';

const FIVE_MINUTES = 5 * 60;

setInterval(async () => {
  const seconds = await idleTime();
  if (seconds !== undefined && seconds > FIVE_MINUTES) document.body.classList.add('is-locked');
}, 10_000);
```

- 取得できるのは時間だけです。押されたキーや、操作されたアプリは分かりません
- 動画を見ているときや文章を読んでいるときも、操作していない時間として数えられます
- Linux では、GNOME と X11 に対応しています。Wayland で動く KDE など、それ以外の環境では `NotSupportedError` で失敗します

ブラウザでは、`powerInfo()` と `idleTime()` は `undefined` を返し、ほかの関数は何も通知しません。
