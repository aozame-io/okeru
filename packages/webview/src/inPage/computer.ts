/** What a page can know of the computer, and what it can have from it. */
import { keepAwake } from '../../../pwa/src/page/awake';
import type { SleepOptions } from '../page/awake';
import type { BluetoothDevice, NetworkDevice, UsbDevice } from '../page/devices';
import type { PowerInfo, ScreenInfo, DeviceInfo, OpenApp, SystemInfo } from '../page/given';
import type { SystemLoad } from '../page/load';
import type { SleepState } from '../page/power';
import { own } from './own';

/**
 * The computer does not go to sleep by itself until the function that this gives is called, or the window is closed. The screen may go off,
 * unless `screen` is true. A browser can only keep the screen on, as `keepAwake()` does, and a Linux may have nothing for it: `onChange`
 * says so. Needs `--allow awake`.
 */
export function preventSleep(options: SleepOptions = {}): () => void {
  const window = own();
  if (window !== undefined) return window.preventSleep(options);
  if (options.screen === true) return keepAwake(options);
  options.onChange?.('unsupported');
  return () => undefined;
}
/** The battery and whether the computer is plugged in. `undefined` in a browser. Needs `--allow power`. */
export async function powerInfo(): Promise<PowerInfo | undefined> {
  const found = await own()?.powerInfo();
  return found;
}
/**
 * Tells it at once and then when it has changed, for which it looks every `everyMs` milliseconds (10000, and never less than 1000). Gives a
 * function that ends it. In a browser it tells nothing. Needs `--allow power`.
 */
export function onPowerChanged(
  listener: (power: PowerInfo) => void,
  { everyMs }: { everyMs?: number } = {},
): () => void {
  return own()?.watchPower(listener, everyMs) ?? (() => undefined);
}
/**
 * Tells `sleep` before the computer goes to sleep, and `wake` afterwards. The computer does not wait for the page. Gives a function that
 * ends it. In a browser it tells nothing. Needs `--allow power`.
 */
export function onSleepChanged(listener: (state: SleepState) => void): () => void {
  return own()?.watchSleep(listener) ?? (() => undefined);
}
/**
 * For how many seconds nobody has touched the keys or the mouse, over all apps. `undefined` in a browser. Fails with a `NotSupportedError` on a
 * Linux that does not say it. Needs `--allow idle`.
 */
export async function idleTime(): Promise<number | undefined> {
  const found = await own()?.idleTime();
  return found;
}
/** All screens of the computer. None in a browser, which has `screen` for the one that it is on. */
export async function screens(): Promise<ScreenInfo[]> {
  return (await own()?.screens()) ?? [];
}
/**
 * What the app has put away with `setSecret` under this name, or `undefined`. The system may ask the person to unlock the place where it is.
 * Needs `--allow secrets`.
 */
export async function getSecret(name: string): Promise<string | undefined> {
  const found = await own()?.getSecret(name);
  return found;
}
/**
 * Puts a password or a token of at most 2560 bytes into the place that the system has for it: the keychain of a Mac, the credentials of
 * Windows, or the keyring of Linux. Nothing (`null`) takes it away. Fails with a `NotSupportedError` where a Linux has none, and is then
 * kept nowhere. A browser keeps nothing either. Needs `--allow secrets`.
 *
 * `verify`: whoever wants the secret has to be the person at the computer, as for `verifyPerson()`, and is asked with these words, such
 * as `open the diary`. Then it has at most 2048 bytes, and needs `--allow identity` too. Fails with a `NotSupportedError` where the
 * system cannot ask.
 */
export async function setSecret(
  name: string,
  text: string | null,
  options: { verify?: string } = {},
): Promise<void> {
  await own()?.setSecret(name, text, options);
}
/** Which system the app runs on, and its version. `undefined` in a browser, which does not say it truly. */
export async function systemInfo(): Promise<SystemInfo | undefined> {
  const found = await own()?.systemInfo();
  return found;
}
/** What this computer is called, and its addresses in the network. `undefined` in a browser. Needs `--allow device`. */
export async function deviceInfo(): Promise<DeviceInfo | undefined> {
  const found = await own()?.deviceInfo();
  return found;
}
/** How busy the computer is now. It takes half a second to see. `undefined` in a browser. Needs `--allow load`. */
export async function systemLoad(): Promise<SystemLoad | undefined> {
  const found = await own()?.systemLoad();
  return found;
}
/**
 * Tells it again and again, every `everyMs` milliseconds (2000, and never less than 1000). It rests while the window is hidden. Gives a
 * function that ends it. In a browser it tells nothing. Needs `--allow load`.
 */
export function onSystemLoad(
  listener: (load: SystemLoad) => void,
  { everyMs }: { everyMs?: number } = {},
): () => void {
  return own()?.watchSystemLoad(listener, everyMs) ?? (() => undefined);
}
/** The apps that the person has open, by their names. None in a browser. Needs `--allow apps`. */
export async function openApps(): Promise<OpenApp[]> {
  return (await own()?.openApps()) ?? [];
}
/**
 * The devices on the same network that say that they are of this kind, such as `_ipp._tcp` for printers. `wait`: how long it listens
 * for them, in milliseconds (3000). Needs `--allow network`, and `--service` with the same kind.
 */
export async function networkDevices(
  service: string,
  { wait = 3000 }: { wait?: number } = {},
): Promise<NetworkDevice[]> {
  return (await own()?.networkDevices(service, wait)) ?? [];
}
/** What is plugged into the computer by USB, without the hubs. Needs `--allow usb`. */
export async function usbDevices(): Promise<UsbDevice[]> {
  return (await own()?.usbDevices()) ?? [];
}
/** What is paired with the computer over Bluetooth, and whether it is connected now. Needs `--allow bluetooth`. */
export async function bluetoothDevices(): Promise<BluetoothDevice[]> {
  return (await own()?.bluetoothDevices()) ?? [];
}
