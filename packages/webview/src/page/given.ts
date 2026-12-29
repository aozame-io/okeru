/** What the window answers, looked at before the page gets it. The words are those of `host/src/`, and `tests/messages.json` has them. */
import type { Brand } from 'valibot';

import { isText, isTexts, jsonIn, tableOf } from '../../../pwa/src/shape';
import type { WindowBounds } from './system';
import type { AppWindow } from './windows';

/** By which the window knows a file or a folder that the person has given to the page. */
export type FileNumber = number & Brand<'FileNumber'>;
export type Given = {
  readonly number: FileNumber;
  readonly name: string;
  readonly isFolder?: boolean;
};

const isNumber = (value: unknown): value is FileNumber => Number.isSafeInteger(value);
const wrong = (): TypeError => new TypeError('the window has given an answer of another form');

function givenOf(value: unknown): Given {
  const { number, name, isFolder } = tableOf(value);
  if (!isNumber(number) || !isText(name)) throw wrong();
  return { number, name, isFolder: isFolder === true };
}
export const givenIn = async (answer: Response): Promise<Given> => givenOf(await jsonIn(answer));
export async function allGivenIn(answer: Response): Promise<Given[]> {
  const all = await jsonIn(answer);
  if (!Array.isArray(all)) throw wrong();
  return all.map(givenOf);
}
type Launched = { readonly target: string; readonly files: readonly Given[] };
export async function launchedIn(answer: Response): Promise<Launched[]> {
  const all = await jsonIn(answer);
  if (!Array.isArray(all)) throw wrong();
  return all.map((one: unknown) => {
    const { target, files } = tableOf(one);
    if (!isText(target) || !Array.isArray(files)) throw wrong();
    return { target, files: files.map(givenOf) };
  });
}
export async function textsIn(answer: Response): Promise<string[]> {
  const all = await jsonIn(answer);
  if (!isTexts(all)) throw wrong();
  return all;
}
/** The names on the way, or null where there is none. */
export async function wayIn(answer: Response): Promise<string[] | null> {
  const way = await jsonIn(answer);
  if (way !== null && !isTexts(way)) throw wrong();
  return way;
}
export const isYes = async (answer: Response): Promise<boolean> => (await jsonIn(answer)) === true;
/** Null where there is none. */
export async function secretIn(answer: Response): Promise<string | null> {
  const text = await jsonIn(answer);
  // What it is goes into no error
  if (text !== null && !isText(text)) throw wrong();
  return text;
}
export async function textIn(answer: Response): Promise<string> {
  const text = await jsonIn(answer);
  if (!isText(text)) throw wrong();
  return text;
}
/** The same words as `Verdict` in `host/src/identity.rs`. */
const VERDICTS = ['verified', 'refused', 'unavailable'] as const;
export type Verdict = (typeof VERDICTS)[number];
export async function verdictIn(answer: Response): Promise<Verdict> {
  const said = await jsonIn(answer);
  const verdict = VERDICTS.find((word) => word === said);
  if (verdict === undefined) throw wrong();
  return verdict;
}
const STATES = ['fullscreen', 'maximized', 'minimized', 'normal'] as const;
const isLength = (value: unknown): value is number => Number.isFinite(value);
export async function boundsIn(answer: Response): Promise<WindowBounds> {
  const { state, x, y, width, height } = tableOf(await jsonIn(answer));
  const known = STATES.find((word) => word === state);
  if (known === undefined || !isLength(x) || !isLength(y) || !isLength(width) || !isLength(height))
    throw wrong();
  return { state: known, x, y, width, height };
}
export type Arrived = { number: number; data: string; files: Given[] };
export type DroppedAt = { left?: number; top?: number };
/** How the computer gets its power. */
export type PowerInfo = {
  /** From 0 to 1. `null` when there is no battery. */
  battery: number | null;
  isCharging: boolean;
  isPluggedIn: boolean;
};
const isAmount = (value: unknown): value is number => Number.isFinite(value);
export async function powerIn(answer: Response): Promise<PowerInfo> {
  const { battery, isCharging, isPluggedIn } = tableOf(await jsonIn(answer));
  if (battery !== null && !isAmount(battery)) throw wrong();
  return { battery, isCharging: isCharging === true, isPluggedIn: isPluggedIn === true };
}
export async function amountIn(answer: Response): Promise<number> {
  const amount = await jsonIn(answer);
  if (!isAmount(amount)) throw wrong();
  return amount;
}
/** One of the screens of the computer. */
export type ScreenInfo = {
  /** As `screen.width` counts it. With `scale`, it is the number of pixels. */
  width: number;
  height: number;
  /** From the top left of the main screen on. */
  x: number;
  y: number;
  /** How many pixels one of the page takes: 2 on most Macs. */
  scale: number;
  isPrimary: boolean;
  /** The window is on it. */
  isCurrent: boolean;
};
export async function screensIn(answer: Response): Promise<ScreenInfo[]> {
  const all = await jsonIn(answer);
  if (!Array.isArray(all)) throw wrong();
  return all.map((one) => {
    const { width, height, x, y, scale, isPrimary, isCurrent } = tableOf(one);
    if (!isAmount(width) || !isAmount(height) || !isAmount(x) || !isAmount(y) || !isAmount(scale))
      throw wrong();
    return {
      width,
      height,
      x,
      y,
      scale,
      isPrimary: isPrimary === true,
      isCurrent: isCurrent === true,
    };
  });
}
const SYSTEMS = ['linux', 'macos', 'windows'] as const;
const PROCESSORS = ['arm64', 'x64'] as const;
/** Which system the app runs on. */
export type SystemInfo = {
  os: (typeof SYSTEMS)[number];
  /** Such as `macOS`, `Windows 11 Pro` or `Ubuntu`. */
  name: string;
  /** Such as `27.3`, `10.0.26200` or `24.04`. Empty on a Linux without versions, such as Arch. */
  version: string;
  /** Of the computer, and not of the app: also `arm64` when an app for Intel is translated. */
  cpu: (typeof PROCESSORS)[number];
};
export async function systemIn(answer: Response): Promise<SystemInfo> {
  const said = tableOf(await jsonIn(answer));
  const { name, version } = said;
  const os = SYSTEMS.find((one) => one === said['os']);
  const cpu = PROCESSORS.find((one) => one === said['cpu']);
  if (os === undefined || cpu === undefined || !isText(name) || !isText(version)) throw wrong();
  return { os, name, version, cpu };
}
/** This computer among others. */
export type DeviceInfo = {
  /** As the person called it. It mostly has their name in it. */
  name: string;
  /** IPv4 and IPv6 in its own network. The one that it sends from comes first. */
  addresses: string[];
};
export async function deviceIn(answer: Response): Promise<DeviceInfo> {
  const { name, addresses } = tableOf(await jsonIn(answer));
  if (!isText(name) || !isTexts(addresses)) throw wrong();
  return { name, addresses };
}

/** An app that the person has open. */
export type OpenApp = {
  /** What the system knows it by: `com.apple.Safari`, `chrome.exe`, `org.mozilla.firefox`. It is the same in every language. */
  id: string;
  /** For people. It may be in their language. */
  name: string;
  /** Whether the person is using it now. `null` where the system does not tell: on Linux with Wayland. */
  isFront: boolean | null;
};
export async function appsIn(answer: Response): Promise<OpenApp[]> {
  const all = await jsonIn(answer);
  if (!Array.isArray(all)) throw wrong();
  return all.map((one) => {
    const { id, name, isFront } = tableOf(one);
    if (!isText(id) || !isText(name)) throw wrong();
    return { id, name, isFront: typeof isFront === 'boolean' ? isFront : null };
  });
}

type Part = { readonly used: number; readonly total: number };
/** What the window counts. That of `cpu` goes on since the computer was started. */
export type Count = Readonly<Record<'cpu' | 'disk' | 'memory', Part>>;
function partOf(value: unknown): Part {
  const { used, total } = tableOf(value);
  if (typeof used !== 'number' || typeof total !== 'number') throw wrong();
  return { used, total };
}
/** Nothing while the window cannot be seen. */
export async function countIn(answer: Response): Promise<Count | undefined> {
  const said = await jsonIn(answer);
  if (said === null) return undefined;
  const { cpu, memory, disk } = tableOf(said);
  return { cpu: partOf(cpu), memory: partOf(memory), disk: partOf(disk) };
}
/** Something on the network that says that it is there. */
export type NetworkDevice = {
  /** What people call it. */
  readonly name: string;
  /** Such as `printer.local`. */
  readonly host: string;
  /** Its number on the network, such as `192.168.1.20`. */
  readonly address: string;
  readonly port: number;
  /** What else it says of itself. What there is depends on the kind. */
  readonly details: Readonly<Record<string, string>>;
};
function deviceOf(value: unknown): NetworkDevice {
  const { name, host, address, port, details } = tableOf(value);
  if (!isText(name) || !isText(host) || !isText(address) || !Number.isSafeInteger(port))
    throw wrong();
  const said = Object.entries(tableOf(details)).filter((one): one is [string, string] =>
    isText(one[1]),
  );
  return { name, host, address, port: Number(port), details: Object.fromEntries(said) };
}
export async function devicesIn(answer: Response): Promise<NetworkDevice[]> {
  const all = await jsonIn(answer);
  if (!Array.isArray(all)) throw wrong();
  return all.map(deviceOf);
}
/** Something that is plugged into the computer. */
export type UsbDevice = {
  /** What the device calls itself. Empty when it does not say. */
  readonly name: string;
  /** Who has made it. Empty when it does not say, and always on Windows. */
  readonly maker: string;
  /** The number of the maker, and that of the product. Together they say which device it is. */
  readonly vendorId: number;
  readonly productId: number;
};
export async function usbIn(answer: Response): Promise<UsbDevice[]> {
  const all = await jsonIn(answer);
  if (!Array.isArray(all)) throw wrong();
  return all.map((one: unknown) => {
    const { name, maker, vendorId, productId } = tableOf(one);
    if (!isText(name) || !isText(maker)) throw wrong();
    if (!Number.isSafeInteger(vendorId) || !Number.isSafeInteger(productId)) throw wrong();
    return { name, maker, vendorId: Number(vendorId), productId: Number(productId) };
  });
}
/** Something that is paired with the computer. */
export type BluetoothDevice = {
  /** What the settings of the system call it. */
  readonly name: string;
  /** Whether it is connected now. */
  readonly connected: boolean;
};
export async function bluetoothIn(answer: Response): Promise<BluetoothDevice[]> {
  const all = await jsonIn(answer);
  if (!Array.isArray(all)) throw wrong();
  return all.map((one: unknown) => {
    const { name, connected } = tableOf(one);
    if (!isText(name) || typeof connected !== 'boolean') throw wrong();
    return { name, connected };
  });
}
export async function listIn(answer: Response): Promise<AppWindow[]> {
  const all = await jsonIn(answer);
  if (!Array.isArray(all)) throw wrong();
  return all.map((one) => {
    const { id, title, isOwn } = tableOf(one);
    if (!isText(id) || !isText(title)) throw wrong();
    return { id, title, isOwn: isOwn === true };
  });
}
/** What another window has sent, with the files that are in it. */
export async function arrivedIn(answer: Response): Promise<Arrived | null> {
  const arrived = await jsonIn(answer);
  if (arrived === null) return null;
  const { number, data, files } = tableOf(arrived);
  if (!Number.isSafeInteger(number) || !isText(data) || !Array.isArray(files)) throw wrong();
  return { number: Number(number), data, files: files.map(givenOf) };
}
/** For `openWindow()`. */
/** Where it was let go. Nothing in it where the system does not say, and null when it is not to become a window. */
export async function dropIn(answer: Response): Promise<DroppedAt | null> {
  const at = await jsonIn(answer);
  if (at === null) return null;
  if (!Array.isArray(at)) throw wrong();
  const { 0: left, 1: top } = tableOf(at);
  return isLength(left) && isLength(top) ? { left, top } : {};
}
const PERMISSIONS = ['denied', 'granted'] as const;
const KEY_STATES = ['free', 'taken', 'unknown', 'unusable'] as const;
export type KeyState = (typeof KEY_STATES)[number];
export async function keyStateIn(answer: Response): Promise<KeyState> {
  const said = await jsonIn(answer);
  const state = KEY_STATES.find((word) => word === said);
  if (state === undefined) throw wrong();
  return state;
}
/** Anything else is as if the person had not been asked yet. */
export const permissionIn = (answer: string): NotificationPermission =>
  PERMISSIONS.find((word) => answer === JSON.stringify(word)) ?? 'default';
