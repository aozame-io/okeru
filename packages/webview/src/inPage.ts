/**
 * `@okeru/webview/page`: for the page of an app. It has all of `@okeru/pwa`, which works in the window as in a browser, and beside it what
 * only a window can do. In a browser that does nothing, so that one app can be used in both.
 */
import { own } from './inPage/own';
import type { KeyState, Reloaded, Verdict } from './page/given';
import type { MenuLine, Tray } from './page/menu';
import type { WhenClosed } from './page/system';

export {
  askPersist,
  canPush,
  closeNotice,
  createTask,
  every,
  keepAwake,
  notify,
  onChanged,
  onReceived,
  openedAsApp,
  outbox,
  renewPush,
  startPush,
  startPwa,
  stopPush,
  storageState,
  toggleFullscreen,
} from '../../pwa/src/page';
export type {
  AwakeOptions,
  AwakeState,
  EveryOptions,
  Job,
  NoticeMessage,
  NotifyOptions,
  Outbox,
  Pwa,
  PwaOptions,
  PwaState,
  PwaTexts,
  PushServer,
  PushState,
  Received,
  StorageState,
  Task,
  TaskState,
  WaitingRequest,
} from '../../pwa/src/page';
export type { MenuLine, Tray } from './page/menu';
export type { Guide, WindowBounds, WindowState, WhenClosed } from './page/system';
export type { BluetoothDevice, NetworkDevice, UsbDevice } from './page/devices';
export type { SleepState } from './page/power';
export type { SystemLoad } from './page/load';
export type { AppWindow, NewWindow } from './page/windows';
export type { SleepOptions } from './page/awake';
export {
  preventSleep,
  powerInfo,
  onPowerChanged,
  onSleepChanged,
  idleTime,
  screens,
  getSecret,
  setSecret,
  systemInfo,
  deviceInfo,
  systemLoad,
  onSystemLoad,
  openApps,
  networkDevices,
  usbDevices,
  bluetoothDevices,
} from './inPage/computer';
export type {
  Argument,
  CommandOptions,
  Result,
  RunningCommand,
  RunOptions,
  Terminal,
  TerminalOptions,
} from './page/programs';
export { runCommand, runInShell, startCommand, openTerminal } from './inPage/programs';
export { pasteIntoOtherApp, mayPaste, askToPaste, openSettings } from './inPage/paste';
export {
  showWindow,
  hideWindow,
  setAlwaysOnTop,
  setTitleBarHeight,
  setProgress,
  setWindowState,
  getWindowBounds,
  openWindow,
  windowId,
  appWindows,
  sendToWindow,
  onSent,
  onWindowsChanged,
  droppedAt,
} from './inPage/windows';
export type {
  DroppedAt,
  Verdict,
  Reloaded,
  KeyState,
  PowerInfo,
  ScreenInfo,
  DeviceInfo,
  OpenApp,
  SystemInfo,
} from './page/given';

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
  /** Of the File System Access API. Every window has these, and so do Chrome and Edge. Safari and Firefox have none. */
  function showOpenFilePicker(options?: {
    multiple?: boolean;
    types?: readonly { description?: string; accept: Record<string, string | readonly string[]> }[];
  }): Promise<FileSystemFileHandle[]>;
  function showSaveFilePicker(options?: {
    suggestedName?: string;
    types?: readonly { description?: string; accept: Record<string, string | readonly string[]> }[];
  }): Promise<FileSystemFileHandle>;
  function showDirectoryPicker(options?: {
    mode?: 'read' | 'readwrite';
  }): Promise<FileSystemDirectoryHandle>;
  /** The files and the link that the app was opened with. `undefined` in Safari and Firefox. */
  var launchQueue:
    | {
        setConsumer: (
          consumer: (launch: {
            readonly targetURL?: string;
            readonly files: readonly FileSystemHandle[];
          }) => void,
        ) => void;
      }
    | undefined;
}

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
 * `fetch()`, but the window speaks to the server and not the page, so CORS does not matter. Only for the addresses in `connect` of
 * okeru.config.ts. In a browser it is `fetch()` itself.
 */
export const appFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
  (own()?.appFetch ?? fetch)(input, init);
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
 * Why the window has loaded the page anew: it had `'crashed'`, or it was `'frozen'` and the person chose to reload it. Otherwise it
 * is `undefined`, also after the page has reloaded itself.
 */
export async function whyReloaded(): Promise<Reloaded | undefined> {
  const found = await own()?.whyReloaded();
  return found;
}
/**
 * Shows the person the file with what went wrong in the app, in their file manager. They can look at it and send it to you. `false` when
 * nothing went wrong yet, and in a browser. Needs `errorLog` in the options.
 */
export async function showErrorLog(): Promise<boolean> {
  return (await own()?.showErrorLog()) ?? false;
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
 * Shows the page of a service that the person signs in on, in their browser, where they may be signed in already. Gives the link that
 * the service ends with. Nobody tells the app when the person closes that page: it gives `undefined` once the app calls this again.
 *
 * @param address where the service begins, with `https`
 * @param back how that link begins, such as `notes://signed-in`. Its first part has to be in `protocol_handlers` of the manifest
 */
export async function signInAt(address: string, back: string): Promise<string | undefined> {
  const window = own();
  if (window === undefined)
    throw new Error(
      'signInAt() works only in the app. In a browser, lead the person to the address',
    );
  const link = await window.signInAt(address, back);
  return link;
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
/**
 * Has the helper of the app do something, and gives what it answers: `await callHelper('resize', { width: 100 }, [file])`. `value` is
 * anything that JSON can have. `files` are those that the person has chosen, and the helper comes to know where they are. Fails with the
 * words of the helper, and in a browser, where there is none. Needs `--helper`.
 */
export function callHelper(
  name: string,
  value?: unknown,
  files: readonly FileSystemHandle[] = [],
): Promise<unknown> {
  const window = own();
  if (window === undefined)
    return Promise.reject(
      new DOMException('a browser has no helper. Ask isInWindow() first', 'NotSupportedError'),
    );
  return window.callHelper(name, value, files);
}
