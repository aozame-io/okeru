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
const STATES = ['fullscreen', 'maximized', 'minimized', 'normal'] as const;
const isLength = (value: unknown): value is number => Number.isFinite(value);
export async function boundsIn(answer: Response): Promise<WindowBounds> {
  const { state, x, y, width, height } = tableOf(await jsonIn(answer));
  const known = STATES.find((word) => word === state);
  if (known === undefined || !isLength(x) || !isLength(y) || !isLength(width) || !isLength(height))
    throw wrong();
  return { state: known, x, y, width, height };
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
export type Arrived = { number: number; data: string; files: Given[] };
export async function arrivedIn(answer: Response): Promise<Arrived | null> {
  const arrived = await jsonIn(answer);
  if (arrived === null) return null;
  const { number, data, files } = tableOf(arrived);
  if (!Number.isSafeInteger(number) || !isText(data) || !Array.isArray(files)) throw wrong();
  return { number: Number(number), data, files: files.map(givenOf) };
}
/** For `openWindow()`. */
export type DroppedAt = { left?: number; top?: number };
/** Where it was let go. Nothing in it where the system does not say, and null when it is not to become a window. */
export async function dropIn(answer: Response): Promise<DroppedAt | null> {
  const at = await jsonIn(answer);
  if (at === null) return null;
  if (!Array.isArray(at)) throw wrong();
  const { 0: left, 1: top } = tableOf(at);
  return isLength(left) && isLength(top) ? { left, top } : {};
}
const PERMISSIONS = ['denied', 'granted'] as const;
/** Anything else is as if the person had not been asked yet. */
export const permissionIn = (answer: string): NotificationPermission =>
  PERMISSIONS.find((word) => answer === JSON.stringify(word)) ?? 'default';
