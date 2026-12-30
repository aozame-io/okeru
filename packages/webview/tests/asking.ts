/** A window that only writes down what the page asks it, and answers as `messages.json` says. */
import { mock, spyOn } from 'bun:test';

import messages from './messages.json';

/** `sent`: what comes after the line of `body`, for another window. */
type Asked = { name: string; body: unknown; sent?: string };
const asked: Asked[] = [];
export const { fetch: realFetch } = globalThis;

/** What the body says. That of a file or a text for the clipboard is no JSON. */
const said = (sent: unknown): unknown => {
  const body = sent instanceof Uint8Array ? new TextDecoder().decode(sent) : sent;
  if (body instanceof Uint8Array || body instanceof ArrayBuffer)
    return new TextDecoder().decode(body);
  if (typeof body !== 'string' || body === '') return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
};
/** The window for `appFetch()`: each answer is empty. */
const fetched = (name: string): Response => {
  if (name === 'fetch') return Response.json(3);
  return name.startsWith('fetchhead') ? Response.json(messages.fetchHead) : new Response('');
};
/** What the window says of a key, and of a call of the helper. */
export const has = { key: 'free', call: 200 };
export const wanted = (...names: string[]): Asked[] =>
  messages.asked
    .filter(({ name }) => names.includes(name.replace(/\/.+$/u, '')))
    .map(({ name, body, sent }) => (sent === undefined ? { name, body } : { name, body, sent }));
/** What the page asks while it does this. */
export async function asks(task: () => Promise<unknown>): Promise<Asked[]> {
  asked.length = 0;
  await task();
  return [...asked];
}

export function beginAsking(): void {
  Object.assign(globalThis, {
    PASS: 'word',
    WINDOW: 'WindowId(1)',
    SYSTEM: 'linux',
    ALLOWED: ['awake', 'power', 'tray'],
    OVERLAY: false,
    LINKED: true,
    ERRORS: false,
    document: {
      title: '',
      fullscreenElement: null,
      baseURI: 'app://localhost/index.html',
      querySelectorAll: () => [{ name: '' }, { name: 'inner' }],
    },
    RUNS: true,
    location: new URL('app://localhost/deep/page'),
  });
  // By which the window knows the page
  spyOn(crypto, 'getRandomValues').mockImplementation(<T>(into: T): T => {
    if (into instanceof Uint32Array) into.set([1, 2, 3, 4]);
    return into;
  });
  globalThis.fetch = Object.assign(
    (path: string, { body }: { body: BodyInit }) => {
      const name = path.replace('app://localhost/~okeru/', '');
      const isSending = name === 'open' || name === 'send';
      const [line, sent] = typeof body === 'string' && isSending ? body.split('\n') : [];
      if (sent === undefined) asked.push({ name, body: said(body) });
      else asked.push({ name, body: said(line), sent });
      // The helper never has anything to say
      if (name.startsWith('linkmore')) return Promise.withResolvers<Response>().promise;
      if (/^link(?:call|send)/u.test(name))
        return Promise.resolve(
          new Response('', { status: name.startsWith('linkcall') ? has.call : 200 }),
        );
      if (name.endsWith('/7')) return Promise.resolve(new Response(name === 'end/7' ? '0' : ''));
      if (name.startsWith('diskdraft/')) return Promise.resolve(Response.json(7));
      if (name.startsWith('fetch')) return Promise.resolve(fetched(name));
      const answer = ['bluetooth', 'find', 'list/2', 'shortcuts', 'usb', 'way/2'].includes(name)
        ? []
        : messages.given;
      const { apps, device, load, power, screens, system } = messages;
      const known: Record<string, unknown> = {
        choose: [messages.given],
        linkopen: 7,
        identity: body === 'null' ? true : 'verified',
        shortcut: has.key,
        run: 7,
        idle: 1.5,
        notice: 'on',
        apps,
        device,
        load,
        power,
        screens,
        system,
      };
      return Promise.resolve(Response.json(known[name] ?? answer));
    },
    { preconnect: () => undefined },
  ) as typeof fetch;
}
// The files of all tests run in one place, and others need the real one
export function endAsking(): void {
  globalThis.fetch = realFetch;
  mock.restore();
  Object.assign(globalThis, { ALLOWED: [] });
  Reflect.deleteProperty(globalThis, 'document');
  Reflect.deleteProperty(globalThis, 'location');
}
