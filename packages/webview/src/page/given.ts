/** What the window answers, looked at before the page gets it. The words are those of `host/src/`, and `tests/messages.json` has them. */
import type { Brand } from 'valibot';

import { isText, isTexts, jsonIn, tableIn, tableOf } from '../../../pwa/src/shape';
import type { Entry } from '../filesTypes';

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
/** Where something is. */
export async function pathIn(answer: Response): Promise<string> {
  const path = await jsonIn(answer);
  if (!isText(path)) throw wrong();
  return path;
}
/** `null` where the system has no such place. */
export async function placeIn(answer: Response): Promise<string | null> {
  const path = await jsonIn(answer);
  if (path !== null && !isText(path)) throw wrong();
  return path;
}
export async function countIn(answer: Response): Promise<number> {
  const count = await jsonIn(answer);
  if (typeof count !== 'number') throw wrong();
  return count;
}
const KINDS = ['file', 'folder', 'other'] as const;
type About = Omit<Entry, 'path' | 'name'>;
function aboutOf(...[kind, size, modified, isLink]: unknown[]): About {
  const known = KINDS.find((one) => one === kind);
  if (known === undefined || typeof size !== 'number' || typeof modified !== 'number')
    throw wrong();
  return { kind: known, size, modified, isLink: isLink === true };
}
export async function aboutIn(answer: Response): Promise<About> {
  const { kind, size, modified, isLink } = tableOf(await jsonIn(answer));
  return aboutOf(kind, size, modified, isLink);
}
/** Each is a row and no table, for a folder may have many thousands. */
export async function rowsIn(answer: Response): Promise<(About & { way: string })[]> {
  const rows = await jsonIn(answer);
  if (!Array.isArray(rows)) throw wrong();
  return rows.map((row: unknown) => {
    if (!Array.isArray(row)) throw wrong();
    const [way, kind, size, modified, isLink, isUnread] = row as unknown[];
    if (!isText(way)) throw wrong();
    const about = aboutOf(kind, size, modified, isLink);
    return Object.assign(about, { way }, isUnread === true ? { isUnread } : {});
  });
}
const CHANGES = ['made', 'changed', 'gone'] as const;
type Changed = { readonly way: string; readonly kind: (typeof CHANGES)[number] };
export function changesOf(news: unknown): { changes: Changed[]; isLost: boolean } {
  const { changes, isLost } = tableOf(news);
  if (!Array.isArray(changes)) throw wrong();
  return {
    isLost: isLost === true,
    changes: changes.map((one: unknown) => {
      const [way, said] = Array.isArray(one) ? (one as unknown[]) : [];
      const kind = CHANGES.find((word) => word === said);
      if (!isText(way) || kind === undefined) throw wrong();
      return { way, kind };
    }),
  };
}
/** Several files in one: a line with how long each is, and then what is in them. */
export async function piecesIn(answer: Response): Promise<(Uint8Array<ArrayBuffer> | null)[]> {
  const all = new Uint8Array(await answer.arrayBuffer());
  let at = all.indexOf(10) + 1;
  const { lengths } = tableIn(`{"lengths":${new TextDecoder().decode(all.subarray(0, at))}}`);
  if (!Array.isArray(lengths)) throw wrong();
  return lengths.map((length: unknown) => {
    if (typeof length !== 'number') return null;
    // Of its own, so that each can be given to a worker by itself
    const piece = all.slice(at, at + length);
    at += length;
    return piece;
  });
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
