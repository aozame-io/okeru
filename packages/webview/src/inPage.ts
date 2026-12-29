import type {
  BluetoothDevice,
  NetworkDevice,
  UsbDevice,
  Verdict,
  KeyState,
  PowerInfo,
  ScreenInfo,
  DeviceInfo,
  OpenApp,
  SystemInfo,
} from './page/given';
/**
 * `@okeru/webview/page`: for the page of an app, what the web has no functions for. In a browser each does nothing, so that one app
 * can be used in both.
 */
import type { SystemLoad } from './page/load';
import type { SleepState } from './page/power';
import type { MenuLine, okeru, Tray, WindowBounds, WindowState, WhenClosed } from './page/system';

export type { MenuLine, Tray, WindowBounds, WindowState, WhenClosed } from './page/system';
export type { SleepState } from './page/power';
export type { SystemLoad } from './page/load';
export type {
  BluetoothDevice,
  NetworkDevice,
  UsbDevice,
  Verdict,
  KeyState,
  PowerInfo,
  ScreenInfo,
  DeviceInfo,
  OpenApp,
  SystemInfo,
} from './page/given';

/** The window puts it there (`page.ts`). A browser has none. */
const own = (): typeof okeru | undefined =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 窓が置いたもの。型はこのパッケージの中で合わせてある
  (globalThis as { okeruWindow?: typeof okeru }).okeruWindow;

/** Whether the page is in a window of `@okeru/webview`. */
export const isInWindow = (): boolean => own() !== undefined;
/** The menus at the top of the window, or on a Mac at the top of the screen. They take the place of the ones before. */
export async function setMenu(menus: readonly MenuLine[]): Promise<void> {
  await own()?.setMenu(menus);
}
/**
 * A menu that looks as those of the system, where the person has clicked. Call it for the event `contextmenu`; in a browser, that has its
 * own menu then. It is done once the menu is closed.
 */
export async function showContextMenu(
  event: MouseEvent,
  items: readonly MenuLine[],
): Promise<void> {
  await own()?.showContextMenu(event, items);
}
/** A picture beside the clock. Nothing (`null`) takes it away. Needs `--allow tray`. */
export async function setTray(tray: Tray | null): Promise<void> {
  await own()?.setTray(tray);
}
/**
 * What happens when the person closes the last window: the app ends (`quit`, as without this), it stays in the Dock or the taskbar (`dock`),
 * or it stays only beside the clock (`tray`, which needs `--allow tray` and `setTray()`).
 */
export async function setWhenClosed(what: WhenClosed): Promise<void> {
  await own()?.setWhenClosed(what);
}
/**
 * Keys that work while other apps are in front, such as `{ 'CmdOrCtrl+Shift+K': search }`. They take the place of the ones before.
 * Gives those that could not be had, as another app has them. A Mac does not tell of all of these. Needs `--allow shortcuts`.
 */
export async function setShortcuts(
  shortcuts: Readonly<Record<string, () => void>>,
): Promise<string[]> {
  return (await own()?.setShortcuts(shortcuts)) ?? Object.keys(shortcuts);
}
/**
 * Whether `setShortcuts()` could have the key. It changes nothing. A key that this window has already is not `taken`.
 *
 * - `free`: no other app has it
 * - `taken`: another app or the system has it
 * - `unknown`: nobody is known to have it, but the system does not tell of all. A Mac never says `free`
 * - `unusable`: there is no such key, or there are no such keys here, as on Wayland and in a browser
 *
 * Needs `--allow shortcuts`.
 */
export async function checkShortcut(key: string): Promise<KeyState> {
  return (await own()?.checkShortcut(key)) ?? 'unusable';
}
/** Whether the app opens when the person logs in. Needs `--allow login`. */
export async function opensAtLogin(): Promise<boolean> {
  return (await own()?.opensAtLogin()) ?? false;
}
/** `hidden`: the window is not shown then. Ask the person first. Needs `--allow login`. */
export async function setOpensAtLogin(
  isWanted: boolean,
  options: { hidden?: boolean } = {},
): Promise<void> {
  await own()?.setOpensAtLogin(isWanted, options);
}
/**
 * Whether `verifyPerson()` can ask: Touch ID or the password of the Mac, or Windows Hello. Not on Linux, and not in a browser. Needs
 * `--allow identity`.
 */
export async function canVerifyPerson(): Promise<boolean> {
  return (await own()?.canVerifyPerson()) ?? false;
}
/**
 * The system asks the person to show that the computer is theirs, with a finger, a face, a PIN or a password. `reason` is what it says
 * besides, such as `show the diary`. `refused`: they did not want to, or were not known. It says nothing to a server, and locks nothing
 * by itself. Needs `--allow identity`.
 */
export async function verifyPerson(reason: string): Promise<Verdict> {
  return (await own()?.verifyPerson(reason)) ?? 'unavailable';
}
/**
 * The computer does not go to sleep by itself until the function that this gives is called, or the window is closed. The screen may go off,
 * unless `screen` is true. Fails with a `NotSupportedError` on a Linux that has nothing for it. Needs `--allow awake`.
 */
export async function preventSleep(
  options: { screen?: boolean } = {},
): Promise<() => Promise<void>> {
  return (await own()?.preventSleep(options)) ?? (() => Promise.resolve());
}
/** The battery and whether the computer is plugged in. `null` in a browser. Needs `--allow power`. */
export async function powerInfo(): Promise<PowerInfo | null> {
  return (await own()?.powerInfo()) ?? null;
}
/**
 * Tells it at once and then when it has changed, for which it looks `every` so many milliseconds (10000, and never less than 1000). Gives a
 * function that ends it. In a browser it tells nothing. Needs `--allow power`.
 */
export function watchPower(
  tell: (power: PowerInfo) => void,
  { every }: { every?: number } = {},
): () => void {
  return own()?.watchPower(tell, every) ?? (() => undefined);
}
/**
 * Tells `sleep` before the computer goes to sleep, and `wake` afterwards. The computer does not wait for the page. Gives a function that
 * ends it. In a browser it tells nothing. Needs `--allow power`.
 */
export function watchSleep(tell: (state: SleepState) => void): () => void {
  return own()?.watchSleep(tell) ?? (() => undefined);
}
/**
 * For how many seconds nobody has touched the keys or the mouse, over all apps. `null` in a browser. Fails with a `NotSupportedError` on a
 * Linux that does not say it. Needs `--allow idle`.
 */
export async function idleTime(): Promise<number | null> {
  return (await own()?.idleTime()) ?? null;
}
/** All screens of the computer. None in a browser, which has `screen` for the one that it is on. */
export async function screens(): Promise<ScreenInfo[]> {
  return (await own()?.screens()) ?? [];
}
/**
 * What the app has put away with `setSecret` under this name, or null. The system may ask the person to unlock the place where it is.
 * Needs `--allow secrets`.
 */
export async function getSecret(name: string): Promise<string | null> {
  return (await own()?.getSecret(name)) ?? null;
}
/**
 * Puts a password or a token of at most 2560 bytes into the place that the system has for it: the keychain of a Mac, the credentials of
 * Windows, or the keyring of Linux. Nothing (`null`) takes it away. Fails with a `NotSupportedError` where a Linux has none, and is then
 * kept nowhere. A browser keeps nothing either. Needs `--allow secrets`.
 */
export async function setSecret(name: string, text: string | null): Promise<void> {
  await own()?.setSecret(name, text);
}
/** Which system the app runs on, and its version. `null` in a browser, which does not say it truly. */
export async function systemInfo(): Promise<SystemInfo | null> {
  return (await own()?.systemInfo()) ?? null;
}
/** What this computer is called, and its addresses in the network. `null` in a browser. Needs `--allow device`. */
export async function deviceInfo(): Promise<DeviceInfo | null> {
  return (await own()?.deviceInfo()) ?? null;
}
/** How busy the computer is now. It takes half a second to see. `null` in a browser. Needs `--allow load`. */
export async function systemLoad(): Promise<SystemLoad | null> {
  return (await own()?.systemLoad()) ?? null;
}
/**
 * Tells it again and again, `every` so many milliseconds (2000, and never less than 1000). It rests while the window is hidden. Gives a
 * function that ends it. In a browser it tells nothing. Needs `--allow load`.
 */
export function watchSystemLoad(
  tell: (load: SystemLoad) => void,
  { every }: { every?: number } = {},
): () => void {
  return own()?.watchSystemLoad(tell, every) ?? (() => undefined);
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
/** Whether a terminal finds the app by its command. Needs `command` in the options. */
export async function hasCommand(): Promise<boolean> {
  return (await own()?.hasCommand()) ?? false;
}
/**
 * Lets a terminal find the app, or not any more. Ask the person first. A Mac may want a password. Fails with an
 * `InvalidModificationError` when another command has the name. Needs `command` in the options.
 */
export async function setCommand(isWanted: boolean): Promise<void> {
  await own()?.setCommand(isWanted);
}
/** Brings the window to the front. */
export async function showWindow(): Promise<void> {
  await own()?.showWindow();
}
/** The app goes on without it. Needs `--allow tray`, by which it comes back. */
export async function hideWindow(): Promise<void> {
  await own()?.hideWindow();
}
/** The window stays in front of those of other apps, until it is called with `false`. Needs `--allow top`. */
export async function setAlwaysOnTop(isWanted: boolean): Promise<void> {
  await own()?.setAlwaysOnTop(isWanted);
}
/**
 * How far something has come, from 0 to 1, on the icon of the app. Nothing (`null`) takes the bar away. Needs `--allow badge`.
 * The number on the icon has a name on the web: `navigator.setAppBadge()`.
 */
export async function setProgress(part: number | null): Promise<void> {
  await own()?.setProgress(part);
}
/**
 * Fills the screen with the window (`maximized`, or `fullscreen` without its frame), takes it down into the bar of the system
 * (`minimized`), or brings it back to its own size (`normal`).
 */
export async function setWindowState(state: WindowState): Promise<void> {
  await own()?.setWindowState(state);
}
/** How large the window is, where it is, and whether it fills the screen. In a browser, what the browser says of itself. */
export async function getWindowBounds(): Promise<WindowBounds> {
  return (
    (await own()?.getWindowBounds()) ?? {
      state: document.fullscreenElement === null ? 'normal' : 'fullscreen',
      x: screenX,
      y: screenY,
      width: outerWidth,
      height: outerHeight,
    }
  );
}
