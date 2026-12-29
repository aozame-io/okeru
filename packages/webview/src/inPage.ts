/**
 * `@okeru/webview/page`: for the page of an app, what the web has no functions for. In a browser each does nothing, so that one app
 * can be used in both.
 */
import type { Verdict } from './page/given';
import type { MenuLine, okeru, Tray } from './page/system';

export type { Verdict } from './page/given';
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
/** Brings the window to the front. */
export async function showWindow(): Promise<void> {
  await own()?.showWindow();
}
/** The app goes on without it. Needs `--allow tray`, by which it comes back. */
export async function hideWindow(): Promise<void> {
  await own()?.hideWindow();
}
