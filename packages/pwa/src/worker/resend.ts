/** Sends what a page sent without a network, once there is one again. What puts it there is in hold.ts. */
/* oxlint-disable no-await-in-loop -- what was sent first arrives first */
import { isTexts, tableIn } from '../../../core/src/shape';
import { aboutOf, WAITING, waitingIn, type WaitingRequest } from '../shared/waiting';
import { DATA, stillKeeping, tellPages } from './data';
import { absolute, scope } from './shared';

const STORE = `${DATA}resend`;
export const TAG = 'okeru:resend';
const WEEK = 7 * 86_400_000;
/** The server may take these later: the person has to sign in again, or it is busy. */
const LATER = new Set([401, 408, 425, 429]);

type Stored = Omit<WaitingRequest, 'id'> & {
  headers: [string, string][];
  credentials: RequestCredentials;
};

/** What put() wrote, or nothing for what cannot be sent. */
function storedIn(answer: Response): Stored | undefined {
  const about = aboutOf(answer);
  const { headers, credentials } = tableIn(answer.headers.get(WAITING));
  return about !== undefined && Array.isArray(headers) && headers.every(isPair)
    ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- fetch() refuses any other text
      { ...about, headers, credentials: credentials as RequestCredentials }
    : undefined;
}
const isPair = (value: unknown): value is [string, string] => isTexts(value) && value.length === 2;

const keyOf = (id: string): string => absolute(`__okeru/waiting/${id}`);
export const changed = (): Promise<void> => tellPages({ okeru: 'waiting' });

export async function put(id: string, about: Stored, body: ArrayBuffer): Promise<void> {
  const store = await caches.open(STORE);
  const type = about.headers.find(([name]) => name === 'content-type')?.[1];
  const headers = new Headers({ [WAITING]: JSON.stringify(about) });
  if (type !== undefined) headers.set('content-type', type);
  await store.put(keyOf(id), new Response(body, { headers }));
}

async function erase(id: string): Promise<void> {
  const store = await caches.open(STORE);
  await store.delete(keyOf(id));
}

/** What the page dropped. One of these may be on its way right now, and must not be written back. */
const dropped = new Set<string>();

/** Keeps one that is not tried any more, and why. */
async function stop(id: string, about: Stored, body: ArrayBuffer): Promise<void> {
  if (dropped.has(id)) return;
  await put(id, about, body);
  // Dropped while it was written, so what was written came after the delete
  if (dropped.has(id)) await erase(id);
}

/** Sends one, and says whether the next one may go too. */
async function sendOne(id: string, again: boolean): Promise<boolean> {
  const store = await caches.open(STORE);
  const found = await store.match(keyOf(id));
  const stored = found === undefined ? undefined : storedIn(found);
  // Dropped by the page in the meantime
  if (found === undefined || stored === undefined) return true;
  const { stopped, ...about } = stored;
  if (stopped !== undefined && !again) return true;
  const body = await found.arrayBuffer();
  if (Date.now() - about.since > WEEK && !again) {
    await stop(id, { ...about, stopped: 'old' }, body);
    return true;
  }
  const { url, method, headers, credentials } = about;
  const keeping = stillKeeping();
  let answer: Response;
  try {
    answer = await fetch(url, {
      method,
      headers,
      credentials,
      body: body.byteLength === 0 ? null : body,
    });
  } catch {
    return false;
  }
  if (answer.ok) {
    await store.delete(keyOf(id));
    return true;
  }
  if (answer.status >= 500 || LATER.has(answer.status)) return false;
  // The person signed out in the meantime
  if (keeping()) await stop(id, { ...about, stopped: answer.status }, body);
  return true;
}

async function sendAll(only?: string): Promise<boolean> {
  const all = await waitingIn(scope);
  if (all.length === 0) return true;
  try {
    // oxlint-disable-next-line no-restricted-syntax -- what was sent first arrives first, and it stops at the first that cannot be sent
    for (const { id } of all) {
      if (only !== undefined && id !== only) continue;
      if (!(await sendOne(id, id === only))) return false;
    }
    return true;
  } finally {
    await changed();
  }
}

let line: Promise<unknown> = Promise.resolve();
/** One after another, so that nothing is sent twice. Says whether all that could go is gone. */
export function sendWaiting(only?: string): Promise<boolean> {
  const before = line;
  const turn = (async () => {
    await before;
    return sendAll(only);
  })();
  line = Promise.allSettled([turn]);
  return turn;
}

/** For the sync event. The browser tries again later when this fails. */
export async function synced(tag: string): Promise<void> {
  if (tag === TAG && !(await sendWaiting())) throw new Error('okeru: some requests still wait');
}

export async function dropWaiting(id: string): Promise<void> {
  dropped.add(id);
  await erase(id);
  await changed();
}
