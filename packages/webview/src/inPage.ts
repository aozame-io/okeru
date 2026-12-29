/**
 * `@okeru/webview/page`: for the page of an app, what the web has no functions for. In a browser each does nothing, so that one app
 * can be used in both.
 */
import type { DeviceInfo, OpenApp, SystemInfo } from './page/given';
import type { SystemLoad } from './page/load';
import type { MenuLine, okeru, Tray } from './page/system';

export type { DeviceInfo, OpenApp, SystemInfo } from './page/given';
export type { SystemLoad } from './page/load';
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
/** Brings the window to the front. */
export async function showWindow(): Promise<void> {
  await own()?.showWindow();
}
/** The app goes on without it. Needs `--allow tray`, by which it comes back. */
export async function hideWindow(): Promise<void> {
  await own()?.hideWindow();
}
