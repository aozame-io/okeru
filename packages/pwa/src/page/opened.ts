import { appWindow } from './window';

/** Set in the storage of a window that was seen to be the one of the app */
const SEEN = 'okeru:app';

function remembered(): boolean {
  try {
    return sessionStorage.getItem(SEEN) !== null;
  } catch {
    // The browser keeps nothing for this site
    return false;
  }
}

function remember(): void {
  try {
    sessionStorage.setItem(SEEN, '1');
  } catch {
    // As above
  }
}

const shown = (mode: string): boolean => matchMedia(`(display-mode: ${mode})`).matches;

/**
 * Whether the page was opened as an app, from its icon or in a window of `@okeru/webview`, and not in a tab of the browser. It starts nothing, so it can be
 * asked anywhere. An app that was installed just now is still in its tab: `installed` of startPwa() is true then.
 */
export function openedAsApp(): boolean {
  if (typeof document === 'undefined') return false;
  if (appWindow() !== undefined) return true;
  if ('standalone' in navigator && navigator.standalone === true) return true;
  let app = ['standalone', 'minimal-ui', 'window-controls-overlay'].some(shown);
  if (!app && shown('fullscreen')) {
    // On a computer a tab says the same as an app once its window fills the screen, so only a window that was seen
    // before counts. On Android a tab gets there only for an element of the page
    app =
      remembered() ||
      (navigator.userAgent.includes('Android') && document.fullscreenElement === null);
  }
  if (app) remember();
  return app;
}
