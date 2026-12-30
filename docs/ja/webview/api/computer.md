# パソコンの情報の関数

すべて `@okeru/webview/page` から import します。必要な情報だけを取得し、その理由をユーザーに説明してください。

## OS と負荷

### `systemInfo()`

```typescript
function systemInfo(): Promise<SystemInfo | undefined>;

type SystemInfo = {
  os: 'linux' | 'macos' | 'windows';
  name: string;
  version: string;
  cpu: 'arm64' | 'x64';
};
```

[アプリが動いている OS](../computer.md#os-の情報)の情報を返します。ブラウザでは `undefined` を返します。

| 戻り値の項目 | 説明                                                                                     |
| ------------ | ---------------------------------------------------------------------------------------- |
| `os`         | OS の種類                                                                                |
| `name`       | OS の名前。`Windows 11 Pro`、`Ubuntu` など                                               |
| `version`    | `27.3` などのバージョン。バージョンのない Linux では空の文字列                           |
| `cpu`        | パソコンの CPU の種類。別の CPU 向けのアプリを変換して動かしている場合も、パソコンのもの |

```ts
import { systemInfo } from '@okeru/webview/page';

const system = await systemInfo();
document.body.dataset['os'] = system?.os ?? 'web';
```

### `deviceInfo()`

```typescript
function deviceInfo(): Promise<DeviceInfo | undefined>;

type DeviceInfo = {
  name: string;
  addresses: string[];
};
```

[パソコンの名前と IP アドレス](../computer.md#パソコンの名前と-ip-アドレス)を返します。ブラウザでは `undefined` を返します。`--allow device` が必要です。

| 戻り値の項目 | 説明                                                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `name`       | ユーザーが付けたパソコンの名前。ユーザー自身の名前が含まれていることが多い                                                 |
| `addresses`  | 接続しているネットワークでの IPv4 と IPv6 のアドレス。通信に使うものが先頭になる。ネットワークに接続していなければ空の配列 |

```ts
import { deviceInfo } from '@okeru/webview/page';

const device = await deviceInfo();
console.log(device?.name, device?.addresses[0]);
```

### `systemLoad()`

```typescript
function systemLoad(): Promise<SystemLoad | undefined>;

type SystemLoad = {
  cpu: number;
  memory: {
    used: number;
    total: number;
  };
  disk: {
    used: number;
    total: number;
  };
};
```

[パソコンの負荷と空き容量](../computer.md#負荷と空き容量)を返します。測定に 0.5 秒かかります。ブラウザでは `undefined` を返します。`--allow load` が必要です。

| 戻り値の項目 | 説明                                                                   |
| ------------ | ---------------------------------------------------------------------- |
| `cpu`        | CPU の使用率。全体を合わせて 0 から 1 まで                             |
| `memory`     | メモリーの使用量 `used` と合計 `total`（バイト）                       |
| `disk`       | ホームフォルダーがあるディスクの使用量 `used` と合計 `total`（バイト） |

```ts
import { systemLoad } from '@okeru/webview/page';

const load = await systemLoad();
if (load !== undefined && load.disk.total - load.disk.used < 1e9) console.log('Under 1 GB left');
```

### `onSystemLoad()`

```typescript
function onSystemLoad(
  listener: (load: SystemLoad) => void,
  options?: {
    everyMs?: number;
  },
): () => void;
```

[`systemLoad()`](#systemload) と同じ値を、繰り返し `listener` に渡します。ウィンドウが隠れている間は休止します。終了するための関数を返します。ブラウザでは呼び出されません。`--allow load` が必要です。

`everyMs` は呼び出す間隔（ミリ秒）です。省略すると `2000` で、`1000` より短くはなりません。

```ts
import { onSystemLoad } from '@okeru/webview/page';

const stop = onSystemLoad(
  ({ cpu }) => {
    document.querySelector('#cpu')!.textContent = `${Math.round(cpu * 100)}%`;
  },
  { everyMs: 5000 },
);
```

### `openApps()`

```typescript
function openApps(): Promise<OpenApp[]>;

type OpenApp = {
  id: string;
  name: string;
  isFront: boolean | undefined;
};
```

[ユーザーが開いているアプリ](../computer.md#開いているアプリ)を返します。自分のアプリも含まれます。ブラウザでは空の配列を返します。`--allow apps` が必要です。

| 項目      | 説明                                                                                 |
| --------- | ------------------------------------------------------------------------------------ |
| `id`      | `com.apple.Safari`、`chrome.exe` など、OS がアプリを区別する名前。比較にはこれを使う |
| `name`    | 表示用の名前。ユーザーの言語になることがある                                         |
| `isFront` | 今使っているアプリかどうか。取得できない Wayland では `undefined`                    |

```ts
import { openApps } from '@okeru/webview/page';

const front = (await openApps()).find(({ isFront }) => isFront);
console.log(front?.name);
```

### `screens()`

```typescript
function screens(): Promise<ScreenInfo[]>;

type ScreenInfo = {
  width: number;
  height: number;
  x: number;
  y: number;
  scale: number;
  isPrimary: boolean;
  isCurrent: boolean;
};
```

パソコンの[すべての画面](../display.md#画面)を返します。ブラウザでは空の配列を返します。表示中の画面は、Web 標準の `screen` で調べられます。

| 項目              | 説明                                   |
| ----------------- | -------------------------------------- |
| `width`、`height` | 大きさ（CSS ピクセル）                 |
| `x`、`y`          | メインの画面の左上を基準にした位置     |
| `scale`           | 1 CSS ピクセルあたりの画素数。`2` など |
| `isPrimary`       | メインの画面かどうか                   |
| `isCurrent`       | ウィンドウが表示されている画面かどうか |

```ts
import { openWindow, screens } from '@okeru/webview/page';

const other = (await screens()).find(({ isCurrent }) => !isCurrent);
if (other !== undefined) await openWindow('/slides.html', { left: other.x, top: other.y });
```

## 電源と離席

### `powerInfo()`

```typescript
function powerInfo(): Promise<PowerInfo | undefined>;

type PowerInfo = {
  battery: number | undefined;
  isCharging: boolean;
  isPluggedIn: boolean;
};
```

[バッテリー](../power.md#バッテリー)の残量と、電源に接続されているかどうかを返します。ブラウザでは `undefined` を返します。`--allow power` が必要です。

| 戻り値の項目  | 説明                                                  |
| ------------- | ----------------------------------------------------- |
| `battery`     | 残量。0 から 1 まで。バッテリーがなければ `undefined` |
| `isCharging`  | 充電中かどうか。満充電のときは `false`                |
| `isPluggedIn` | 電源に接続されているかどうか                          |

```ts
import { powerInfo } from '@okeru/webview/page';

const power = await powerInfo();
if (power?.isPluggedIn === false) console.log(`${Math.round((power.battery ?? 1) * 100)}% left`);
```

### `onPowerChanged()`

```typescript
function onPowerChanged(
  listener: (power: PowerInfo) => void,
  options?: {
    everyMs?: number;
  },
): () => void;
```

[`powerInfo()`](#powerinfo) と同じ値を、最初と、変わるたびに `listener` に渡します。終了するための関数を返します。ブラウザでは呼び出されません。`--allow power` が必要です。

`everyMs` は確認する間隔（ミリ秒）です。省略すると `10000` で、`1000` より短くはなりません。

```ts
import { onPowerChanged } from '@okeru/webview/page';

const stop = onPowerChanged(({ isPluggedIn }) => {
  document.body.classList.toggle('saves-power', !isPluggedIn);
});
```

### `onSleepChanged()`

```typescript
function onSleepChanged(listener: (state: SleepState) => void): () => void;

type SleepState = 'sleep' | 'wake';
```

パソコンが[スリープ](../power.md#スリープ)する直前に `'sleep'`、復帰したあとに `'wake'` を `listener` に渡します。パソコンは、ページの処理が終わるのを待ちません。終了するための関数を返します。ブラウザと、systemd も elogind もない Linux では呼び出されません。`--allow power` が必要です。

```ts
import { onSleepChanged } from '@okeru/webview/page';

const stop = onSleepChanged((state) => {
  if (state === 'wake') location.reload();
});
```

### `idleTime()`

```typescript
function idleTime(): Promise<number | undefined>;
```

すべてのアプリを通して、[キーボードやマウスが操作されていない時間](../power.md#離席)を**秒数**で返します。ブラウザでは `undefined` を返します。`--allow idle` が必要です。Wayland で動く KDE のように、取得できない Linux では `NotSupportedError` で失敗します。

```ts
import { idleTime } from '@okeru/webview/page';

const seconds = await idleTime();
if (seconds !== undefined && seconds > 5 * 60) document.body.classList.add('is-locked');
```

### `preventSleep()`

```typescript
function preventSleep(options?: SleepOptions): () => void;

type SleepOptions = AwakeOptions & {
  screen?: boolean;
};

type AwakeOptions = {
  onChange?: (state: AwakeState) => void;
};

type AwakeState = 'on' | 'off' | 'refused' | 'unsupported';
```

戻り値の関数を呼び出すか、ウィンドウを閉じるまで、[パソコンの自動スリープを防ぎます](../awake.md)。`--allow awake` が必要です。指定していない場合は、その場で `NotAllowedError` を投げます。

| `options` の項目 | 説明                                                                                | 省略時                            |
| ---------------- | ----------------------------------------------------------------------------------- | --------------------------------- |
| `screen`         | `true` にすると、画面も消えないようにする                                           | `false`（画面は消えることがある） |
| `onChange`       | 状態が変わると、`'on'`、`'refused'`、`'unsupported'` のいずれかを渡して呼び出される | 通知されない                      |

ブラウザで防げるのは、画面が消えることだけです。`screen` を指定しない場合、状態は `'unsupported'` になります。

```ts
import { preventSleep } from '@okeru/webview/page';

const allowSleep = preventSleep({ onChange: (state) => console.log(state) });
await fetch('/api/backup', { method: 'POST' });
allowSleep();
```

## 機器

### `networkDevices()`

```typescript
function networkDevices(
  service: string,
  options?: {
    wait?: number;
  },
): Promise<NetworkDevice[]>;

type NetworkDevice = {
  readonly name: string;
  readonly host: string;
  readonly address: string;
  readonly port: number;
  readonly details: Readonly<Record<string, string>>;
};
```

`_ipp._tcp`（プリンター）のような種類を `service` に指定して、[同じネットワークにある機器](../devices.md)を探します。一定の時間待ってから、最大で 200 台を返します。ブラウザでは空の配列を返します。`--allow network` と、同じ種類を指定した `--service` が必要です。

`wait` は待つ時間（ミリ秒）で、`100` から `30000` まで指定できます。省略すると `3000` です。

| 項目      | 説明                           |
| --------- | ------------------------------ |
| `name`    | 機器の名前                     |
| `host`    | `printer.local` などのホスト名 |
| `address` | IP アドレス                    |
| `port`    | ポート番号                     |
| `details` | 機器が公開しているその他の情報 |

| エラー              | 発生する条件                                                                         |
| ------------------- | ------------------------------------------------------------------------------------ |
| `NotAllowedError`   | `service` が `--service` に含まれていない。または macOS の確認で、ユーザーが拒否した |
| `InvalidStateError` | `wait` が範囲外。または Linux で Avahi が動いていない                                |

```ts
import { networkDevices } from '@okeru/webview/page';

const printers = await networkDevices('_ipp._tcp', { wait: 5000 });
console.log(printers.map(({ name, address, port }) => `${name}: ${address}:${port}`));
```

### `usbDevices()`

```typescript
function usbDevices(): Promise<UsbDevice[]>;

type UsbDevice = {
  readonly name: string;
  readonly maker: string;
  readonly vendorId: number;
  readonly productId: number;
};
```

[USB でつながっている機器](../devices.md#usb-の機器)を返します。ハブは含みません。ブラウザでは空の配列を返します。`--allow usb` が必要です。

| 項目                    | 説明                                                 |
| ----------------------- | ---------------------------------------------------- |
| `name`                  | 機器の名前。不明な場合は空の文字列                   |
| `maker`                 | メーカーの名前。不明な場合と、Windows では空の文字列 |
| `vendorId`、`productId` | メーカーの番号と製品の番号                           |

```ts
import { usbDevices } from '@okeru/webview/page';

const hasScanner = (await usbDevices()).some(({ vendorId }) => vendorId === 0x04b8);
```

### `bluetoothDevices()`

```typescript
function bluetoothDevices(): Promise<BluetoothDevice[]>;

type BluetoothDevice = {
  readonly name: string;
  readonly connected: boolean;
};
```

[Bluetooth でペアリングした機器](../devices.md#bluetooth-の機器)を返します。`name` は OS の設定に表示される名前、`connected` は今接続されているかどうかです。ブラウザと、BlueZ のない Linux では空の配列を返します。`--allow bluetooth` が必要です。macOS の確認でユーザーが拒否した場合と、1 分以内に応答しなかった場合は、`NotAllowedError` で失敗します。

```ts
import { bluetoothDevices } from '@okeru/webview/page';

const connected = (await bluetoothDevices()).filter((device) => device.connected);
console.log(connected.map(({ name }) => name));
```
