/** What the window answers, looked at before the page gets it. The words are those of `host/src/`, and `tests/messages.json` has them. */
import type { Brand } from 'valibot';

import { isText, isTexts, jsonIn, tableOf } from '../../../pwa/src/shape';
import type { WindowBounds } from './system';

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
