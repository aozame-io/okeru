/** The window of the page, and the others of the app. */
import type { DroppedAt } from '../page/given';
import type { WindowBounds, WindowState } from '../page/system';
import type { AppWindow, NewWindow } from '../page/windows';
import { own } from './own';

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
 * How high the title bar is that the page paints itself, in pixels (32 at first). The buttons to close the window and the others lie in its
 * middle. 0 takes them away. Needs `window-controls-overlay` in the `display_override` of the manifest.
 */
export async function setTitleBarHeight(height: number): Promise<void> {
  await own()?.setTitleBarHeight(height);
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
 * when `receiver` is done; what it throws is passed on. A second call takes the place of the first. Gives a function that ends it.
 */
export function onSent(receiver: (data: unknown) => unknown): () => void {
  return own()?.onSent(receiver) ?? (() => undefined);
}
/** Tells when a window of the app opens, closes or has another title. Gives a function that ends it. */
export function onWindowsChanged(listener: (windows: AppWindow[]) => void): () => void {
  return own()?.onWindowsChanged(listener) ?? (() => undefined);
}
/**
 * For `dragend`: where the person has let go of a tab outside of all windows of the app, for `openWindow()`. `undefined` when it is not to
 * become a window: another window took it, it was let go over a window, or the person pressed Escape. Where the system does not tell
 * the place (Wayland), there is no `left` and `top` in it.
 */
export async function droppedAt(event: DragEvent): Promise<DroppedAt | undefined> {
  const found = await own()?.droppedAt(event);
  return found;
}
