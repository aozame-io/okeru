/**
 * `@okeru/webview/page`: for the page of an app, what the web has no functions for. In a browser each does nothing, so that one app
 * can be used in both.
 */
import type { DroppedAt } from './page/given';
import type { MenuLine, okeru, Tray, WindowBounds, WindowState } from './page/system';
import type { AppWindow, NewWindow, windows } from './page/windows';

export type { MenuLine, Tray, WindowBounds, WindowState } from './page/system';
export type { DroppedAt } from './page/given';
export type { AppWindow, NewWindow } from './page/windows';

type Own = typeof okeru & typeof windows;

/** The window puts it there (`page.ts`). A browser has none. */
const own = (): Own | undefined =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 窓が置いたもの。型はこのパッケージの中で合わせてある
  (globalThis as { okeruWindow?: Own }).okeruWindow;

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
/**
 * Opens a page of the app in another window, and gives the id of it. With `data`, only once the page there has it: until then, keep
 * your own. It fails when the page there fails or closes, and then there is no other window. Nothing in a browser.
 */
export async function openWindow(
  address: string,
  options: NewWindow = {},
): Promise<string | undefined> {
  const id = await own()?.openWindow(address, options);
  return id;
}
/** The id of this window, by which others can send something to it. Nothing in a browser. */
export const windowId = (): string | undefined => own()?.windowId();
/** All windows of the app, also the own one. */
export async function appWindows(): Promise<AppWindow[]> {
  return (await own()?.appWindows()) ?? [];
}
/** Sends something to another window, such as a tab. It is done when the page there has it, and fails when it does not take it. */
export async function sendToWindow(id: string, data: unknown): Promise<void> {
  const window = own();
  if (window === undefined) throw new DOMException('there is no such window', 'NotFoundError');
  await window.sendToWindow(id, data);
}
/**
 * Gets what `openWindow()` and `sendToWindow()` send to this window, also what came before. The other window hears that it is there
 * when `receiver` is done; what it throws is passed on. A second call takes the place of the first.
 */
export function onSent(receiver: (data: unknown) => unknown): void {
  own()?.onSent(receiver);
}
/** Tells when a window of the app opens, closes or has another title. Gives a function that ends it. */
export function onWindowsChanged(listener: (windows: AppWindow[]) => void): () => void {
  return own()?.onWindowsChanged(listener) ?? (() => undefined);
}
/**
 * For `dragend`: where the person has let go of a tab outside of all windows of the app, for `openWindow()`. `null` when it is not to
 * become a window: another window took it, it was let go over a window, or the person pressed Escape. Where the system does not tell
 * the place (Wayland), there is no `left` and `top` in it.
 */
export async function droppedAt(event: DragEvent): Promise<DroppedAt | null> {
  return (await own()?.droppedAt(event)) ?? null;
}
