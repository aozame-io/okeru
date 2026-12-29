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
const PERMISSIONS = ['denied', 'granted'] as const;
/** Anything else is as if the person had not been asked yet. */
export const permissionIn = (answer: string): NotificationPermission =>
  PERMISSIONS.find((word) => answer === JSON.stringify(word)) ?? 'default';
/** Only what the window has given has one. The folders of Windows come from its web view, which does not tell where they are. */
export function numberOf(file: object): FileNumber {
  const number: unknown = 'number' in file ? file.number : undefined;
  if (!isNumber(number)) throw new TypeError('the window does not know this file');
  return number;
}
/** By which the window knows a program. */
export async function numberIn(answer: Response): Promise<number> {
  const number = await jsonIn(answer);
  if (!isNumber(number)) throw wrong();
  return number;
}
/** What a program ended with, or null when it was stopped. */
export async function codeIn(answer: Response): Promise<number | null> {
  const code = await jsonIn(answer);
  if (code !== null && !isNumber(code)) throw wrong();
  return code;
}
