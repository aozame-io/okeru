/** What the window answers, looked at before the page gets it. The words are those of `host/src/`, and `tests/messages.json` has them. */
import type { Brand } from 'valibot';

import { isText, isTexts, jsonIn, tableOf } from '../../../pwa/src/shape';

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
export async function textIn(answer: Response): Promise<string> {
  const text = await jsonIn(answer);
  if (!isText(text)) throw wrong();
  return text;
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
const PERMISSIONS = ['denied', 'granted'] as const;
/** Anything else is as if the person had not been asked yet. */
export const permissionIn = (answer: string): NotificationPermission =>
  PERMISSIONS.find((word) => answer === JSON.stringify(word)) ?? 'default';
