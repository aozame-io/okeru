/** What the window answers about files and folders by where they are, looked at before the page gets it (`host/src/files/disk.rs`). */
import { isText, jsonIn, tableIn, tableOf } from '../../../core/src/shape';
import type { Entry } from '../filesTypes';
import { wrong } from './given';

/** `null` where the system has no such place. */
export async function placeIn(answer: Response): Promise<string | undefined> {
  const path = await jsonIn(answer);
  if (path === null) return undefined;
  if (!isText(path)) throw wrong();
  return path;
}
export async function wholeNumberIn(answer: Response): Promise<number> {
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
export async function piecesIn(answer: Response): Promise<(Uint8Array<ArrayBuffer> | undefined)[]> {
  const all = new Uint8Array(await answer.arrayBuffer());
  let at = all.indexOf(10) + 1;
  const { lengths } = tableIn(`{"lengths":${new TextDecoder().decode(all.subarray(0, at))}}`);
  if (!Array.isArray(lengths)) throw wrong();
  return lengths.map((length: unknown) => {
    if (typeof length !== 'number') return undefined;
    // Of its own, so that each can be given to a worker by itself
    const piece = all.slice(at, at + length);
    at += length;
    return piece;
  });
}
