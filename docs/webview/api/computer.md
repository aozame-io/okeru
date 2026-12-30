# Functions for the computer

All come from `@okeru/webview/page`. The person's computer is not yours: ask only for what you need, and say why.

## The system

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

[Which system](../computer.md#the-system) the app runs on. `undefined` in a browser.

| What it gives | What it is                                                                    |
| ------------- | ----------------------------------------------------------------------------- |
| `os`          | the kind of system                                                            |
| `name`        | such as `Windows 11 Pro` or `Ubuntu`                                          |
| `version`     | such as `27.3`. Empty on a Linux without versions                             |
| `cpu`         | the processor of the computer, also when it translates an app for another one |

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

[What this computer is called](../computer.md#its-name-and-addresses). `undefined` in a browser. Needs `--allow device`.

| What it gives | What it is                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------- |
| `name`        | as the person has called it. It mostly has their name in it                                                     |
| `addresses`   | its IPv4 and IPv6 addresses in its own network. The one that it sends from comes first. Empty without a network |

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

[How busy the computer is](../computer.md#how-busy-it-is). It takes half a second to see. `undefined` in a browser. Needs `--allow load`.

| What it gives | What it is                                                    |
| ------------- | ------------------------------------------------------------- |
| `cpu`         | from 0 to 1, for all processors together                      |
| `memory`      | `used` and `total`, in bytes                                  |
| `disk`        | `used` and `total` of the disk with the home folder, in bytes |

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

Calls the `listener` with what [`systemLoad()`](#systemload) gives, again and again. While the window is hidden it rests. Gives the function that ends it. In a browser it tells nothing. Needs `--allow load`.

`everyMs` is the time between two calls, in milliseconds: `2000` when left out, and never less than `1000`.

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

[The apps that the person has open](../computer.md#the-apps-that-are-open), your own among them. Empty in a browser. Needs `--allow apps`.

| Of each app | What it is                                                                            |
| ----------- | ------------------------------------------------------------------------------------- |
| `id`        | what the system knows it by, such as `com.apple.Safari` or `chrome.exe`. Compare this |
| `name`      | for people. It may be in their language                                               |
| `isFront`   | whether the person is using it now. `undefined` on Wayland, which does not tell       |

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

[All screens](../display.md#screens) of the computer. Empty in a browser, which has `screen` for the one it is on.

| Of each screen    | What it is                                           |
| ----------------- | ---------------------------------------------------- |
| `width`, `height` | its size, as the page counts it                      |
| `x`, `y`          | where it is, from the top left of the main screen on |
| `scale`           | how many pixels one of the page takes, such as 2     |
| `isPrimary`       | whether it is the main one                           |
| `isCurrent`       | whether the window is on it                          |

```ts
import { openWindow, screens } from '@okeru/webview/page';

const other = (await screens()).find(({ isCurrent }) => !isCurrent);
if (other !== undefined) await openWindow('/slides.html', { left: other.x, top: other.y });
```

## Power and being away

### `powerInfo()`

```typescript
function powerInfo(): Promise<PowerInfo | undefined>;

type PowerInfo = {
  battery: number | undefined;
  isCharging: boolean;
  isPluggedIn: boolean;
};
```

[The battery](../power.md#the-battery), and whether the computer is plugged in. `undefined` in a browser. Needs `--allow power`.

| What it gives | What it is                                     |
| ------------- | ---------------------------------------------- |
| `battery`     | from 0 to 1, or `undefined` when there is none |
| `isCharging`  | whether it is being charged. A full one is not |
| `isPluggedIn` | whether the power comes from the wall          |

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

Calls the `listener` with what [`powerInfo()`](#powerinfo) gives, at once and then when it has changed. Gives the function that ends it. In a browser it tells nothing. Needs `--allow power`.

`everyMs` is how often it looks, in milliseconds: `10000` when left out, and never less than `1000`.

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

Calls the `listener` with `'sleep'` just before the computer [goes to sleep](../power.md#sleep), and with `'wake'` afterwards. The computer does not wait for the page. Gives the function that ends it. In a browser, and on a Linux without systemd or elogind, it tells nothing. Needs `--allow power`.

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

For how many **seconds** [nobody has touched the keys or the mouse](../power.md#being-away), over all apps. `undefined` in a browser. Needs `--allow idle`. On a Linux that does not say it, such as KDE on Wayland, it fails with a `NotSupportedError`.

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

[Keeps the computer awake](../awake.md) until the function that it gives is called, or the window closes. Needs `--allow awake`, and throws a `NotAllowedError` at once without it.

| Of `options` | What it is                                                        | When left out                  |
| ------------ | ----------------------------------------------------------------- | ------------------------------ |
| `screen`     | `true` keeps the screen on, too                                   | `false`: the screen may go off |
| `onChange`   | called with the new state: `'on'`, `'refused'` or `'unsupported'` | you are not told               |

A browser can only keep the screen on. Without `screen`, its state is `'unsupported'`.

```ts
import { preventSleep } from '@okeru/webview/page';

const allowSleep = preventSleep({ onChange: (state) => console.log(state) });
await fetch('/api/backup', { method: 'POST' });
allowSleep();
```

## Devices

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

[The devices on the same network](../devices.md) that say that they are of this kind, such as `_ipp._tcp` for printers. It listens first, and then gives up to 200 of them. Empty in a browser. Needs `--allow network`, and `--service` with the same kind.

`wait` is how long it listens, in milliseconds from `100` to `30000`: `3000` when left out.

| Of each device | What it is                  |
| -------------- | --------------------------- |
| `name`         | what people call it         |
| `host`         | such as `printer.local`     |
| `address`      | its IP address              |
| `port`         | its port                    |
| `details`      | what else it says of itself |

| It fails with       | When                                                                    |
| ------------------- | ----------------------------------------------------------------------- |
| `NotAllowedError`   | the `service` is not in `--service`, or the person has said no to macOS |
| `InvalidStateError` | `wait` is out of its range, or Avahi does not run on Linux              |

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

[What is plugged in by USB](../devices.md#devices-on-usb), without the hubs. Empty in a browser. Needs `--allow usb`.

| Of each device          | What it is                                         |
| ----------------------- | -------------------------------------------------- |
| `name`                  | what it calls itself, or empty                     |
| `maker`                 | who has made it, or empty. Always empty on Windows |
| `vendorId`, `productId` | the numbers of the maker and of the product        |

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

[What is paired with the computer over Bluetooth](../devices.md#devices-on-bluetooth). `name` is what the settings call it, and `connected` says whether it is connected now. Empty in a browser, and on a Linux without BlueZ. Needs `--allow bluetooth`. When the person says no to macOS, or does not answer within a minute, it fails with a `NotAllowedError`.

```ts
import { bluetoothDevices } from '@okeru/webview/page';

const connected = (await bluetoothDevices()).filter((device) => device.connected);
console.log(connected.map(({ name }) => name));
```
