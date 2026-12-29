/**
 * `@okeru/webview/page`: for the page of an app, what the web has no functions for. In a browser each does nothing, so that one app
 * can be used in both.
 */
import type { MenuLine, okeru, Tray, WindowBounds, WindowState } from './page/system';

export type { MenuLine, Tray, WindowBounds, WindowState } from './page/system';

declare global {
  /** What TypeScript does not have yet of the web: https://developer.mozilla.org/docs/Web/API/WindowControlsOverlay */
  // oxlint-disable-next-line typescript/consistent-type-definitions -- ほかの型の宣言（@types/*）と重なっても合わさるように
  interface WindowControlsOverlay extends EventTarget {
    readonly visible: boolean;
    ongeometrychange: ((event: Event) => void) | null;
    getTitlebarAreaRect: () => DOMRect;
  }
  // oxlint-disable-next-line typescript/consistent-type-definitions -- 元からある Navigator に足す
  interface Navigator {
    /** There when the manifest has `window-controls-overlay`, and in Chrome and Edge. Other browsers have none. */
    readonly windowControlsOverlay: WindowControlsOverlay;
  }
}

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
/**
 * How high the title bar is that the page paints itself, in pixels (32 at first). The buttons to close the window and the others lie in its
 * middle. 0 takes them away. Needs `window-controls-overlay` in the `display_override` of the manifest.
 */
export async function setTitleBarHeight(height: number): Promise<void> {
  await own()?.setTitleBarHeight(height);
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
