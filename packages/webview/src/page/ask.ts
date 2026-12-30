declare const PASS: string;
/** What the app calls this window (`AppWindow` in `windows.ts`). */
declare const WINDOW: string;
export const ownId = WINDOW;
/** As Rust calls it. The web views leave out different things. */
declare const SYSTEM: 'linux' | 'macos' | 'windows';
export const system = SYSTEM;
/** What the maker of the app has said that it uses (`Allowed` in `../about.ts`). */
declare const ALLOWED: readonly string[];
export const isAllowed = (name: string): boolean => ALLOWED.includes(name);

/** For what the page asks for and the maker of the app has not said. */
export const notAllowed = (what: string): DOMException =>
  new DOMException(
    `the app does not say that it uses this. Add \`${what}\` to \`allow\` in okeru.config.ts, or give --allow ${what} to the command`,
    'NotAllowedError',
  );
/** What each question needs (`needed` in `host/src/host.rs`). The window decides, and says nothing more than that it may not be. */
const NEEDS: Readonly<Record<string, string>> = {
  disk: 'files',
  diskwrite: 'files',
  diskdraft: 'files',
  tray: 'tray',
  whenclosed: 'tray',
  notice: 'notifications',
  noticepicture: 'notifications',
  unnotice: 'notifications',
  shortcuts: 'shortcuts',
  shortcut: 'shortcuts',
  login: 'login',
  identity: 'identity',
  top: 'top',
  progress: 'badge',
  secret: 'secrets',
  setsecret: 'secrets',
  awake: 'awake',
  idle: 'idle',
  power: 'power',
  watchsleep: 'power',
  paste: 'paste',
  maypaste: 'paste',
  asktopaste: 'paste',
  device: 'device',
  load: 'load',
  apps: 'apps',
  find: 'network',
  usb: 'usb',
  bluetooth: 'bluetooth',
};

/** In full, for a `<base>` that gets into the page would send all else to another site, with the word in it. */
const whole = (name: string): string => new URL(`/~okeru/${name}`, location.href).href;
/** What the window shows as from the page itself: a frame of another site in it does not know the word. */
export const asOwn = (text: string): string => PASS + text;
const HEADERS = { 'x-okeru': PASS };

const KINDS: Partial<Record<number, string>> = {
  403: 'NotAllowedError',
  404: 'NotFoundError',
  // Only who writes a file is told so, and asks the person
  412: 'AbortError',
  409: 'TypeMismatchError',
  // What the page has read is not there any more
  410: 'VersionError',
  422: 'InvalidModificationError',
  // The window has heard it before, and what it said then did not come
  425: 'NetworkError',
  501: 'NotSupportedError',
};
const now = (): Pick<typeof globalThis, 'fetch' | 'XMLHttpRequest'> => ({
  fetch: globalThis.fetch,
  XMLHttpRequest: globalThis.XMLHttpRequest,
});
let own: ReturnType<typeof now> | undefined;
/**
 * Keeps those of before the page runs. What answers requests in place of a server (MSW), or writes them down, puts its own into
 * their place, and is not to see or change what is asked of the window.
 */
export function keepOwn(): void {
  own = now();
}
const TRIES = 5;
let count = 0;
/** Each question has one of its own, by which the window does nothing twice (`Once` in `host/src/host/pass.rs`). */
function next(): string {
  count += 1;
  return `${String(performance.timeOrigin)}-${String(count)}`;
}
/**
 * The web view of Windows does not pass on everything while a window opens. Then the window has heard nothing of it, and
 * the page asks once more.
 */
async function send(address: string, init: RequestInit, tries: number): Promise<Response> {
  try {
    const { fetch: get } = own ?? now();
    return await get.call(globalThis, address, init);
  } catch (error) {
    if (system !== 'windows' || tries <= 1) throw error;
  }
  await new Promise((resolve) => {
    setTimeout(resolve, 20);
  });
  return send(address, init, tries - 1);
}
/** One of the questions that the window knows (`host/src/host/asked.rs`). */
export async function ask(name: string, body?: BodyInit): Promise<Response> {
  const headers = { ...HEADERS, 'x-okeru-number': next() };
  const init = { method: 'POST', headers, body: body ?? '' };
  const answer = await send(whole(name), init, TRIES);
  if (answer.ok) return answer;
  const text = await answer.text();
  if (answer.status === 400) throw new TypeError(text);
  const needed = NEEDS[name.replace(/\/.*$/u, '')];
  if (answer.status === 403 && needed !== undefined && !isAllowed(needed)) throw notAllowed(needed);
  throw new DOMException(text, KINDS[answer.status] ?? 'InvalidStateError');
}
/** The page stands still until the window has answered, as `alert` wants it. */
export function askAndWait(name: string, body: string): string {
  const { XMLHttpRequest: Asking } = own ?? now();
  const request = new Asking();
  request.open('POST', whole(name), false);
  Object.entries(HEADERS).forEach(([header, value]) => request.setRequestHeader(header, value));
  request.send(body);
  return request.responseText;
}
