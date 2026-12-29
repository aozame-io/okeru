/** What the web has no name for: the functions of `@okeru/webview/page` (`../inPage.ts`) come here through `okeruWindow`. */
import { ask, isAllowed, system } from './ask';
import {
  type BluetoothDevice,
  bluetoothIn,
  devicesIn,
  type NetworkDevice,
  type UsbDevice,
  usbIn,
} from './devices';
import {
  helpIn,
  isYes,
  numberOf,
  textsIn,
  amountIn,
  type ScreenInfo,
  screensIn,
  secretIn,
  verdictIn,
  type Verdict,
  keyStateIn,
  type KeyState,
  boundsIn,
  appsIn,
  deviceIn,
  type DeviceInfo,
  type OpenApp,
  type SystemInfo,
  systemIn,
} from './given';
import { isPressed } from './keys';
import { loadNow, type SystemLoad, watchLoad } from './load';
import { powerNow, watchPower, watchSleep } from './power';

export type MenuLine = {
  /** What it says. */
  label?: string;
  /** Such as `CmdOrCtrl+N`. */
  key?: string;
  /** What the system does itself. It is in English, unless there is a label. */
  role?:
    | 'close'
    | 'copy'
    | 'cut'
    | 'fullscreen'
    | 'minimize'
    | 'paste'
    | 'quit'
    | 'redo'
    | 'selectAll'
    | 'separator'
    | 'undo';
  /** With this there is a mark at it, or a place for one. */
  checked?: boolean;
  disabled?: boolean;
  /** The lines of a menu in the menu. */
  items?: readonly MenuLine[];
  onClick?: () => void;
};
export type Tray = {
  /** Shown when the mouse is on the picture. */
  tooltip?: string;
  /** The way to a PNG picture in the app, such as `/tray.png`. Without it, it is the icon of the app. */
  icon?: string;
  /** On a Mac: the picture is a form in black, and has the colour that the others have. */
  isTemplate?: boolean;
  items?: readonly MenuLine[];
  /** The app goes on when its last window is closed. The picture brings the window back. */
  staysOpen?: boolean;
  /** The window comes to the front, too. Not on Linux, where a click opens the menu. */
  onClick?: () => void;
};
/** How a window fills the screen. */
export type WindowState = 'fullscreen' | 'maximized' | 'minimized' | 'normal';
/** In the dots of the page, and with the frame of the window. */
export type WindowBounds = {
  state: WindowState;
  x: number;
  y: number;
  width: number;
  height: number;
};
/** What happens when the person closes the last window. */
export type WhenClosed = 'dock' | 'quit' | 'tray';
type Sent = Omit<MenuLine, 'items' | 'onClick'> & { id: string; items?: Sent[] };

/** By who asked for them, so that new ones take the place of the old ones. */
const wanted = {
  menu: new Map<string, MenuLine>(),
  popup: new Map<string, MenuLine>(),
  tray: new Map<string, MenuLine>(),
  keys: new Map<string, MenuLine>(),
};
let onTray: (() => void) | undefined;

function send(lines: readonly MenuLine[], of: 'menu' | 'popup' | 'tray'): Sent[] {
  return lines.map(({ items, onClick, ...line }) => {
    const id = `${of}-${String(wanted[of].size)}`;
    wanted[of].set(id, onClick === undefined ? line : { ...line, onClick });
    return { ...line, id, ...(items === undefined ? {} : { items: send(items, of) }) };
  });
}

/** The window says it when the person has chosen one. */
export function okeruChosen(id: string, isTray: boolean): void {
  if (isTray) onTray?.();
  else
    Object.values(wanted)
      .find((lines) => lines.has(id))
      ?.get(id)
      ?.onClick?.();
}

/** Why the computer is to stay awake, one for each that asked. */
const reasons = new Set<{ readonly screen: boolean }>();
let turn: Promise<unknown> = Promise.resolve();
/** One after the other: the window answers two questions at once in any order. */
async function tellAwake(): Promise<void> {
  const before = turn;
  const telling = (async () => {
    await before;
    const all = [...reasons];
    const kind = all.some(({ screen }) => screen) ? 'screen' : 'system';
    await ask('awake', JSON.stringify(all.length === 0 ? null : kind));
  })();
  turn = Promise.allSettled([telling]);
  await telling;
}
// The page before this one in the window may have asked for it
if (isAllowed('awake')) void tellAwake();

export const okeru = {
  async preventSleep({ screen = false } = {}): Promise<() => Promise<void>> {
    const reason = { screen };
    reasons.add(reason);
    try {
      await tellAwake();
    } catch (error) {
      reasons.delete(reason);
      throw error;
    }
    return async () => {
      if (reasons.delete(reason)) await tellAwake();
    };
  },
  async setMenu(menus: readonly MenuLine[]): Promise<void> {
    wanted.menu.clear();
    await ask('menu', JSON.stringify(send(menus, 'menu')));
  },
  async showContextMenu(event: MouseEvent, lines: readonly MenuLine[]): Promise<void> {
    // That of the web view would come as well
    event.preventDefault();
    wanted.popup.clear();
    const { button, clientX, clientY } = event;
    // Windows counts the dots of the screen, and the others those of the page
    const dots = system === 'windows' ? devicePixelRatio : 1;
    // The system knows best where the mouse is, also in a page that is made larger. A key has no mouse
    const at = button === 2 || system === 'macos' ? null : [clientX * dots, clientY * dots];
    await ask('popup', JSON.stringify({ items: send(lines, 'popup'), at }));
  },
  async setTray(tray: Tray | null): Promise<void> {
    wanted.tray.clear();
    onTray = tray?.onClick;
    const {
      tooltip = document.title,
      icon = null,
      isTemplate = false,
      items = [],
      staysOpen = false,
    } = tray ?? {};
    const sent = { tooltip, icon, isTemplate, stays: staysOpen, items: send(items, 'tray') };
    await ask('tray', JSON.stringify(tray === null ? null : sent));
  },
  async setWhenClosed(what: WhenClosed): Promise<void> {
    await ask('whenclosed', JSON.stringify(what));
  },
  /** Gives the keys that another app has already, or that there are not. */
  async setShortcuts(shortcuts: Readonly<Record<string, () => void>>): Promise<string[]> {
    wanted.keys = new Map(
      Object.entries(shortcuts).map(([key, onClick]) => [`key-${key}`, { key, onClick }]),
    );
    const sent = [...wanted.keys].map(([id, { key }]) => ({ id, key }));
    const refused = await textsIn(await ask('shortcuts', JSON.stringify(sent)));
    return refused.map((id) => id.replace('key-', ''));
  },
  async checkShortcut(key: string): Promise<KeyState> {
    return keyStateIn(await ask('shortcut', JSON.stringify(key)));
  },
  async opensAtLogin(): Promise<boolean> {
    return isYes(await ask('login', 'null'));
  },
  async setOpensAtLogin(isWanted: boolean, { hidden = false } = {}): Promise<void> {
    await ask('login', JSON.stringify({ wanted: isWanted, hidden }));
  },
  async canVerifyPerson(): Promise<boolean> {
    return isYes(await ask('identity', 'null'));
  },
  async verifyPerson(reason: string): Promise<Verdict> {
    return verdictIn(await ask('identity', JSON.stringify({ reason })));
  },
  powerInfo: powerNow,
  watchPower,
  watchSleep,
  async idleTime(): Promise<number> {
    return amountIn(await ask('idle'));
  },
  async screens(): Promise<ScreenInfo[]> {
    return screensIn(await ask('screens'));
  },
  async getSecret(name: string): Promise<string | null> {
    return secretIn(await ask('secret', JSON.stringify({ name })));
  },
  async setSecret(name: string, text: string | null): Promise<void> {
    await ask('setsecret', JSON.stringify({ name, text }));
  },
  async systemInfo(): Promise<SystemInfo> {
    return systemIn(await ask('system'));
  },
  async deviceInfo(): Promise<DeviceInfo> {
    return deviceIn(await ask('device'));
  },
  systemLoad: loadNow,
  watchSystemLoad(tell: (load: SystemLoad) => void, every?: number): () => void {
    if (!isAllowed('load'))
      throw new DOMException('the app does not use the load', 'NotAllowedError');
    return watchLoad(tell, every);
  },
  async openApps(): Promise<OpenApp[]> {
    return appsIn(await ask('apps'));
  },
  async networkDevices(service: string, wait: number): Promise<NetworkDevice[]> {
    return devicesIn(await ask('find', JSON.stringify({ service, wait })));
  },
  async usbDevices(): Promise<UsbDevice[]> {
    return usbIn(await ask('usb'));
  },
  async bluetoothDevices(): Promise<BluetoothDevice[]> {
    return bluetoothIn(await ask('bluetooth'));
  },
  async hasCommand(): Promise<boolean> {
    return isYes(await ask('command', 'null'));
  },
  async setCommand(isWanted: boolean): Promise<void> {
    await ask('command', JSON.stringify(isWanted));
  },
  async callHelper(
    name: string,
    value?: unknown,
    files: readonly FileSystemHandle[] = [],
  ): Promise<unknown> {
    const sent = { name, value, files: files.map((file) => numberOf(file)) };
    return helpIn(await ask('help', JSON.stringify(sent)));
  },
  async showWindow(): Promise<void> {
    await ask('show');
  },
  async hideWindow(): Promise<void> {
    // Without the picture there would be no way back
    if (!isAllowed('tray'))
      throw new DOMException('the app does not use the tray', 'NotAllowedError');
    await ask('hide');
  },
  async getWindowBounds(): Promise<WindowBounds> {
    const bounds = await boundsIn(await ask('state', 'null'));
    // A part of the page that fills the screen does so without the window, which does not hear of it everywhere
    return document.fullscreenElement === null ? bounds : { ...bounds, state: 'fullscreen' };
  },
  async setWindowState(state: WindowState): Promise<void> {
    if (state !== 'fullscreen' && document.fullscreenElement !== null)
      await document.exitFullscreen();
    await ask('state', JSON.stringify(state));
  },
  async setProgress(part: number | null): Promise<void> {
    if (part !== null && !Number.isFinite(part)) throw new TypeError('a part is from 0 to 1');
    await ask('progress', JSON.stringify(part));
  },
  async setAlwaysOnTop(isWanted: boolean): Promise<void> {
    await ask('top', JSON.stringify(isWanted));
  },
};

// The web view of Windows has the keys, and the menu does not come to know of them
if (system === 'windows')
  addEventListener('keydown', (event: KeyboardEvent) => {
    const line = [...wanted.menu.values()].find(
      ({ key, disabled }) => key !== undefined && disabled !== true && isPressed(key, event),
    );
    if (line?.onClick === undefined || event.defaultPrevented) return;
    event.preventDefault();
    line.onClick();
  });
