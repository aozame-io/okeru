/** Keeps what a page sends without a network. resend.ts sends it later. */
import { WAITING } from '../waiting';
import { matcher, stillKeeping } from './data';
import { changed, put, sendWaiting, TAG } from './resend';
import { type Asked, own, worker } from './shared';

const paths = (own.resend ?? []).map(matcher);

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
    } catch {
      // Without a network it waits below
    }
  }
  // The page was told that it was not sent, also while what waits already was going first.
  // Chromium does not say here that the page gave up, so there it still waits
  signal.throwIfAborted();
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
