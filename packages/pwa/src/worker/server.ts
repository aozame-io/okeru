/** Brings a file of a build from the server, and sees whether it is the right one. */
/* oxlint-disable no-await-in-loop -- the names of a file are tried in order */
import type { Build } from '../shared/build';
import { absolute } from './shared';

export type Whole = { name: string; files: Build['files'] };

/** Whether an answer is what the build wrote. While a build is being uploaded, some files are still the old ones. */
export async function isOf(answer: Response, hash: string): Promise<boolean> {
  const body = await answer.clone().arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.startsWith(hash);
}

/** Set on a file that was taken although it is not what the build wrote. */
export const UNSURE = 'okeru-unsure';

const marked = (answer: Response): Response => {
  const headers = new Headers(answer.headers);
  headers.set(UNSURE, '1');
  return new Response(answer.body, { headers });
};

/**
 * Whether a file that is not what the build wrote is surely wrong. Some hosts answer with a page for a file that is not
 * there yet. And with a page of the build before, the app would stay the old one until the next build.
 */
async function isWrong(
  answer: Response,
  { path, asked }: Build['files'][number],
  before: readonly Whole[],
): Promise<boolean> {
  if (asked === undefined) return /text\/html/iu.test(answer.headers.get('content-type') ?? '');
  const olds = before.flatMap(({ files }) => files.filter((file) => file.path === path));
  const same = await Promise.all(olds.map(({ hash }) => isOf(answer, hash)));
  return same.includes(true);
}

/**
 * The page has just loaded most of its files itself, and then the browser still has them. This never asks the network,
 * and the hash says whether it is a file of the build before.
 */
async function fromBrowser(path: string, hash: string): Promise<Response | undefined> {
  try {
    const answer = await fetch(
      new Request(absolute(path), { cache: 'only-if-cached', mode: 'same-origin' }),
    );
    return answer.ok && (await isOf(answer, hash)) ? answer : undefined;
  } catch {
    return undefined;
  }
}

/** A page is asked for by each of its names: some servers have /about and no /about.html, others the reverse. */
export async function fromServer(
  file: Build['files'][number],
  last: boolean,
  before: readonly Whole[] = [],
): Promise<Response> {
  const { path, hash, asked = [] } = file;
  const found = await fromBrowser(path, hash);
  if (found !== undefined) return found;
  const tried: string[] = [];
  // oxlint-disable-next-line no-restricted-syntax -- asks under one name after another, and stops at the first that has the file
  for (const name of new Set([path, ...asked])) {
    // Past the browser's own cache, which may still hold a file of the build before
    const answer = await fetch(new Request(absolute(name), { cache: 'reload' }));
    if (answer.ok && (await isOf(answer, hash))) return answer;
    // A host may change files on their way (put a script into a page, make an image smaller), and does so every time
    if (answer.ok && last && !(await isWrong(answer, file, before))) return marked(answer);
    tried.push(
      `${absolute(name)} ${answer.ok ? 'is of another build' : `answered ${String(answer.status)}`}`,
    );
  }
  throw new Error(`okeru: ${tried.join(', ')}`);
}
