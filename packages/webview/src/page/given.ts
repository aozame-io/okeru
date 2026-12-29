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

/** By which the window knows what `appFetch()` has begun. */
export type FetchNumber = number & Brand<'FetchNumber'>;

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
export async function fetchNumberIn(answer: Response): Promise<FetchNumber> {
  const number = await jsonIn(answer);
  if (!Number.isSafeInteger(number)) throw wrong();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it was looked at just now
  return number as FetchNumber;
}
/** The beginning of the answer of a server. */
export async function headIn(
  answer: Response,
): Promise<{ status: number; statusText: string; headers: Headers }> {
  const { status, statusText, headers } = tableOf(await jsonIn(answer));
  if (typeof status !== 'number' || !isText(statusText) || !Array.isArray(headers)) throw wrong();
  const all = new Headers();
  headers.forEach((line: unknown) => {
    if (!isTexts(line)) throw wrong();
    const [name = '', value = ''] = line;
    // A server may send one that no browser takes
    try {
      all.append(name, value);
    } catch {}
  });
  return { status, statusText, headers: all };
}
const PERMISSIONS = ['denied', 'granted'] as const;
/** Anything else is as if the person had not been asked yet. */
export const permissionIn = (answer: string): NotificationPermission =>
  PERMISSIONS.find((word) => answer === JSON.stringify(word)) ?? 'default';
