/**
 * `@okeru/webview/page`: for the page of an app, what the web has no functions for. In a browser each does nothing, so that one app
 * can be used in both.
 */
import type { BluetoothDevice, NetworkDevice, UsbDevice } from './page/given';
import type { MenuLine, okeru, Tray } from './page/system';

export type { BluetoothDevice, NetworkDevice, UsbDevice } from './page/given';
export type { MenuLine, Tray } from './page/system';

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
/** A picture beside the clock. Nothing (`null`) takes it away. Needs `--allow tray`. */
export async function setTray(tray: Tray | null): Promise<void> {
  await own()?.setTray(tray);
}
/**
 * Keys that work while other apps are in front, such as `{ 'CmdOrCtrl+Shift+K': search }`. They take the place of the ones before.
 * Gives those that could not be had, as another app has them. Needs `--allow shortcuts`.
 */
export async function setShortcuts(
  shortcuts: Readonly<Record<string, () => void>>,
): Promise<string[]> {
  return (await own()?.setShortcuts(shortcuts)) ?? Object.keys(shortcuts);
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
/** Brings the window to the front. */
export async function showWindow(): Promise<void> {
  await own()?.showWindow();
}
/** The app goes on without it. Needs `--allow tray`, by which it comes back. */
export async function hideWindow(): Promise<void> {
  await own()?.hideWindow();
}
