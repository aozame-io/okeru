/**
 * `@okeru/webview/page`: for the page of an app, what the web has no functions for. In a browser each does nothing, so that one app
 * can be used in both.
 */
import type { Allowable } from './about';
import type { Guide, MenuLine, okeru, Tray } from './page/system';

export type { Guide, MenuLine, Tray } from './page/system';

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
 * Goes to the app that was in front before this one and pastes there: the text, or without one what is in the clipboard already. The text
 * stays in the clipboard. Gives `false` when nothing was pasted, and then the person can still do it. In a browser it is only copied.
 * Needs `--allow paste`.
 */
export async function pasteIntoOtherApp(text?: string): Promise<boolean> {
  const window = own();
  if (window !== undefined) return window.pasteIntoOtherApp(text);
  if (text !== undefined) await navigator.clipboard.writeText(text);
  return false;
}
/** Whether the system lets the app do that. On a Mac the person has to allow it first (`askToPaste`). Needs `--allow paste`. */
export async function mayPaste(): Promise<boolean> {
  return (await own()?.mayPaste()) ?? false;
}
/**
 * Shows the person where to allow it, unless they have. Gives what `mayPaste` gives, at once. On a Mac a frame stands around the settings
 * until then, with the steps beside it: `guide` changes its look, and `false` leaves it away. Needs `--allow paste`.
 */
export async function askToPaste(guide: Guide | false = {}): Promise<boolean> {
  return (await own()?.askToPaste(guide)) ?? false;
}
/**
 * Opens the page of the system's settings where the person allows something that the app uses, by the name that it has in `--allow`.
 * Gives `false` when there is no such page.
 */
export async function openSettings(what: Allowable): Promise<boolean> {
  return (await own()?.openSettings(what)) ?? false;
}
/** Brings the window to the front. */
export async function showWindow(): Promise<void> {
  await own()?.showWindow();
}
/** The app goes on without it. Needs `--allow tray`, by which it comes back. */
export async function hideWindow(): Promise<void> {
  await own()?.hideWindow();
}
