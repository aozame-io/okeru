/** Keeps what a page sent without a network, and sends it when there is one again. */
/* oxlint-disable no-await-in-loop -- what was sent first arrives first */
import { WAITING, waitingIn, type WaitingRequest } from '../waiting';
import { DATA, matcher, stillKeeping, tellPages } from './data';
import { absolute, type Asked, own, scope, worker } from './shared';

const STORE = `${DATA}resend`;
const TAG = 'okeru:resend';
const WEEK = 7 * 86_400_000;
/** The server may take these later: the person has to sign in again, or it is busy. */
const LATER = new Set([401, 408, 425, 429]);
const paths = (own.resend ?? []).map(matcher);

type Stored = Omit<WaitingRequest, 'id'> & {
  headers: [string, string][];
  credentials: RequestCredentials;
};

const keyOf = (id: string): string => absolute(`__okeru/waiting/${id}`);
const changed = (): Promise<void> => tellPages({ okeru: 'waiting' });

async function put(id: string, about: Stored, body: ArrayBuffer): Promise<void> {
  const store = await caches.open(STORE);
  const type = about.headers.find(([name]) => name === 'content-type')?.[1];
  const headers = new Headers({ [WAITING]: JSON.stringify(about) });
  if (type !== undefined) headers.set('content-type', type);
  await store.put(keyOf(id), new Response(body, { headers }));
}

/** Sends one, and says whether the next one may go too. */
async function sendOne(id: string, again: boolean): Promise<boolean> {
  const store = await caches.open(STORE);
  const found = await store.match(keyOf(id));
  // Dropped by the page in the meantime
  if (found === undefined) return true;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- this worker wrote it
  const { stopped, ...about } = JSON.parse(found.headers.get(WAITING) ?? '{}') as Stored;
  if (stopped !== undefined && !again) return true;
  const body = await found.arrayBuffer();
  if (Date.now() - about.since > WEEK && !again) {
    await put(id, { ...about, stopped: 'old' }, body);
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
  if (keeping()) await put(id, { ...about, stopped: answer.status }, body);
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

let last = 0;
async function send({ request }: Asked): Promise<Response> {
  const keeping = stillKeeping();
  const { url, method, credentials, signal } = request;
  const body = await request.arrayBuffer();
  const headers = new Headers(request.headers);
  // An answer can get lost after the server did what was asked. By this the server can tell it was the same request
  if (!headers.has('idempotency-key')) headers.set('idempotency-key', crypto.randomUUID());
  // What waits already goes first
  if (await sendWaiting()) {
    try {
      return await fetch(url, {
        method,
        headers,
        credentials,
        signal,
        body: body.byteLength === 0 ? null : body,
      });
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  if (!keeping()) throw new Error('okeru: the person signed out before this was sent');
  last = Math.max(Date.now(), last + 1);
  const id = `${String(last)}-${crypto.randomUUID().slice(0, 8)}`;
  await put(id, { url, method, credentials, headers: [...headers], since: last }, body);
  await changed();
  try {
    // Only Chromium sends when no page is open. Elsewhere it is sent when a page of the app is there again
    await worker.registration.sync?.register(TAG);
  } catch {
    // Switched off by the person
  }
  return Response.json({ waiting: true }, { status: 202, headers: { [WAITING]: id } });
}

/** The answer to something sent to one of the paths that wait. */
export function answerSent(event: Asked): Promise<Response> | undefined {
  const { method, url, mode } = event.request;
  if (method === 'GET' || method === 'HEAD' || mode === 'navigate') return undefined;
  return paths.some((takes) => takes(url)) ? send(event) : undefined;
}

/** For the sync event. The browser tries again later when this fails. */
export async function synced(tag: string): Promise<void> {
  if (tag === TAG && !(await sendWaiting())) throw new Error('okeru: some requests still wait');
}

export async function dropWaiting(id: string): Promise<void> {
  const store = await caches.open(STORE);
  await store.delete(keyOf(id));
  await changed();
}
