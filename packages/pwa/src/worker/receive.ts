/**
 * What another app shares comes as a form that is sent to the server. It is kept here instead, also without a network,
 * and the page that opens reads it with onReceived().
 */
import { isStale, RECEIVED, receivedCache } from '../shared/received';
import { absolute, type Asked, own, plain, scope } from './shared';

const { received } = own;
const action = received === undefined ? undefined : absolute(received.action);

async function receive({ request }: Asked, to: string): Promise<Response> {
  try {
    const store = await caches.open(receivedCache(scope));
    // What no page asked for in a day is not wanted any more
    const before = await store.keys();
    await Promise.all(before.filter(({ url }) => isStale(url)).map((key) => store.delete(key)));
    const headers = new Headers({
      [RECEIVED]: encodeURIComponent(JSON.stringify(received?.fields ?? {})),
    });
    const type = request.headers.get('content-type');
    if (type !== null) headers.set('content-type', type);
    const id = `${String(Date.now())}-${crypto.randomUUID().slice(0, 8)}`;
    await store.put(
      absolute(`__okeru/received/${id}`),
      new Response(await request.blob(), { headers }),
    );
  } catch (error) {
    // The app opens all the same
    console.error('okeru: what was shared could not be kept', error);
  }
  // The page is asked for with GET, so that reloading it does not send the form again
  return Response.redirect(to, 303);
}

/** The answer to a form that another app sends to the `share_target` of the manifest. */
export function answerShared(event: Asked): Promise<Response> | undefined {
  const { method, mode, url } = event.request;
  if (action === undefined || method !== 'POST' || mode !== 'navigate') return undefined;
  return plain(url) === plain(action) ? receive(event, action) : undefined;
}
