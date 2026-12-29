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
const PERMISSIONS = ['denied', 'granted'] as const;
/** Anything else is as if the person had not been asked yet. */
export const permissionIn = (answer: string): NotificationPermission =>
  PERMISSIONS.find((word) => answer === JSON.stringify(word)) ?? 'default';
