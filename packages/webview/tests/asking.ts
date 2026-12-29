/** A window that only writes down what the page asks it, and answers as `messages.json` says. */
import { mock, spyOn } from 'bun:test';

import messages from './messages.json';

type Asked = { name: string; body: unknown };
const asked: Asked[] = [];
export const { fetch: realFetch } = globalThis;

/** What the body says. That of a file or a text for the clipboard is no JSON. */
const said = (body: unknown): unknown => {
  if (typeof body !== 'string' || body === '') return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
};
/** What the window says of a key. */
export const has = { key: 'free' };
export const wanted = (...names: string[]): Asked[] =>
  messages.asked
    .filter(({ name }) => names.includes(name.replace(/\/\d+$/u, '')))
    .map(({ name, body }) => ({ name, body }));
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
    ALLOWED: ['power', 'tray'],
    OVERLAY: false,
    document: { title: '', fullscreenElement: null, baseURI: 'app://localhost/index.html' },
    RUNS: true,
    location: { protocol: 'app:', host: 'localhost', href: 'app://localhost/deep/page' },
  });
  // By which the window knows the page
  spyOn(crypto, 'getRandomValues').mockImplementation(<T>(into: T): T => {
    if (into instanceof Uint32Array) into.set([1, 2, 3, 4]);
    return into;
  });
  globalThis.fetch = Object.assign(
    (path: string, { body }: { body: BodyInit }) => {
      const name = path.replace('app://localhost/~okeru/', '');
      asked.push({ name, body: said(body) });
      if (name.endsWith('/7')) return Promise.resolve(new Response(name === 'end/7' ? '0' : ''));
      const answer = ['bluetooth', 'find', 'list/2', 'shortcuts', 'usb', 'way/2'].includes(name)
        ? []
        : messages.given;
      const { apps, device, load, power, screens, system } = messages;
      const known: Record<string, unknown> = {
        choose: [messages.given],
        identity: body === 'null' ? true : 'verified',
        shortcut: has.key,
        run: 7,
        idle: 1.5,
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
