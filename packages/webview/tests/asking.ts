/** A window that only writes down what the page asks it, and answers as `messages.json` says. */
import messages from './messages.json';

type Asked = { name: string; body: unknown };
const asked: Asked[] = [];
export const { fetch: realFetch } = globalThis;

/** What the body says. That of a file or a text for the clipboard is no JSON. */
const said = (sent: unknown): unknown => {
  const body = sent instanceof Uint8Array ? new TextDecoder().decode(sent) : sent;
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
    .filter(({ name }) => names.includes(name.replace(/\/.+$/u, '')))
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
    location: { protocol: 'app:', host: 'localhost' },
  });
  globalThis.fetch = Object.assign(
    (path: string, { body }: { body: BodyInit }) => {
      const name = path.replace('/~okeru/', '');
      asked.push({ name, body: said(body) });
      const answer = ['bluetooth', 'find', 'list/2', 'shortcuts', 'usb', 'way/2'].includes(name)
        ? []
        : messages.given;
      const { apps, device, load, power, screens, system } = messages;
      const known: Record<string, unknown> = {
        choose: [messages.given],
        identity: body === 'null' ? true : 'verified',
        shortcut: has.key,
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
  Object.assign(globalThis, { ALLOWED: [] });
  Reflect.deleteProperty(globalThis, 'document');
  Reflect.deleteProperty(globalThis, 'location');
}
