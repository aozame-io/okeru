/**
 * `startPush()` of `@okeru/pwa` in a window. No push service reaches one, so it asks the server (`../../../pwa/src/push/queue.ts`) for as
 * long as the app runs. What comes meanwhile waits there.
 */
import { isText, jsonIn, tableIn, tableOf } from '../../../core/src/shape';
import type { PushServer, PushState } from '../../../pwa/src/page/push';
import type { NoticeMessage } from '../../../pwa/src/push/message';
import { isAllowed, system } from './ask';
import { appFetch } from './fetch';
import { notify } from './notice';
import { Notice } from './notification';

/** Has the server and the name of this app there, while notifications are on. */
const ON = 'okeru:push';
/** In milliseconds, after something went wrong. Each time it is twice as long. */
const FIRST = 2000;
const LAST = 5 * 60_000;

type Kept = { server: string; endpoint: string };
function kept(): Kept | undefined {
  const { server, endpoint } = tableIn(localStorage.getItem(ON));
  return isText(server) && isText(endpoint) ? { server, endpoint } : undefined;
}
/** Those of the last call. They are not kept, for they may say who the person is. */
let own: PushServer['headers'];
let listening: AbortController | undefined;

const say = (
  { server, endpoint }: Kept,
  method: string,
  more: { got?: readonly string[] } = {},
  signal: AbortSignal | null = null,
): Promise<Response> => {
  const isOwn = new URL(server).origin === location.origin;
  return (isOwn ? fetch : appFetch)(server, {
    method,
    headers: { ...own, 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint, ...more }),
    signal,
  });
};
async function signUp(at: Kept): Promise<void> {
  const { ok, status } = await say(at, 'POST');
  if (!ok) throw new Error(`okeru: ${at.server} did not keep this app (${String(status)})`);
}

type Come = { id: string; notice: NoticeMessage };
/** The server of the app wrote it, and `notify()` looks at each part again. */
function comeIn(said: unknown): Come[] {
  if (!Array.isArray(said)) throw new Error('okeru: the server answered with something else');
  return said.flatMap((one: unknown) => {
    const { id, notice } = tableOf(one);
    if (!isText(id) || !isText(tableOf(notice)['title'])) return [];
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as above
    return [{ id, notice: notice as NoticeMessage }];
  });
}
async function show({ id, notice }: Come): Promise<string> {
  try {
    await notify(notice);
  } catch (error) {
    // It would come again and again
    console.warn('okeru: a notification could not be shown', error);
  }
  return id;
}
/** Until then, or until the network is there again. */
async function pause(wait: number, signal: AbortSignal): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<unknown>();
  const timer = setTimeout(resolve, wait);
  const options = { once: true, signal };
  addEventListener('online', resolve, options);
  signal.addEventListener('abort', resolve, { once: true });
  await promise;
  clearTimeout(timer);
  removeEventListener('online', resolve);
}
type Turn = { got: readonly string[]; wait: number };
/** Asks once, and says how to go on. */
async function turn(at: Kept, { got, wait }: Turn, signal: AbortSignal): Promise<Turn> {
  const began = performance.now();
  try {
    const answer = await say(at, 'POST', { got }, signal);
    if (!answer.ok) throw new Error(`okeru: ${at.server} said ${String(answer.status)}`);
    const come = comeIn(await jsonIn(answer));
    await Promise.all(come.filter(({ id }) => !got.includes(id)).map(show));
    // One that never holds a question would be asked without an end
    if (come.length === 0 && performance.now() - began < FIRST) await pause(FIRST, signal);
    return { got: come.map(({ id }) => id), wait: FIRST };
  } catch (error) {
    if (!signal.aborted) {
      console.warn('okeru: the server cannot be reached for notifications now', error);
      await pause(wait, signal);
    }
    return { got, wait: Math.min(LAST, wait * 2) };
  }
}
async function listen(at: Kept, signal: AbortSignal): Promise<void> {
  let next: Turn = { got: [], wait: FIRST };
  // oxlint-disable-next-line no-restricted-syntax -- 止められるまで、1つずつ聞き続ける
  while (!signal.aborted) {
    // oxlint-disable-next-line no-await-in-loop -- 前の答えで、次に聞くことが決まる
    next = await turn(at, next, signal);
  }
}
/** Only one window of the app does it, and another goes on when that one closes. */
async function begin(at: Kept): Promise<void> {
  listening?.abort();
  const control = new AbortController();
  listening = control;
  const { signal } = control;
  try {
    await navigator.locks.request(ON, { signal }, () => listen(at, signal));
  } catch (error) {
    if (!signal.aborted) console.warn('okeru: this window gets no notifications', error);
  }
}

const MAY = isAllowed('notifications');
/** Only a Mac asks the person. `Notification` of the other web views wants a press for that. */
async function permitted(): Promise<PushState> {
  if (!MAY) {
    throw new DOMException(
      'the app does not say that it uses notifications: `--allow notifications`',
      'NotAllowedError',
    );
  }
  if (system !== 'macos') return 'on';
  const permission = await Notice.requestPermission();
  if (permission === 'granted') return 'on';
  return permission === 'denied' ? 'refused' : 'off';
}
const name = (): string => {
  const letters = String.fromCodePoint(...crypto.getRandomValues(new Uint8Array(32)));
  const word = btoa(letters).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return `okeru-window:${word}`;
};

export async function startPush({
  server = '/okeru-push',
  headers,
}: PushServer): Promise<PushState> {
  const { href, protocol } = new URL(server, location.href);
  if (!/^https?:$/u.test(protocol) || href.startsWith('http://app.localhost/')) {
    throw new TypeError(
      "okeru: the pages of the app are in the window, so say where its server is: startPush({ server: 'https://app.example.com/okeru-push' })",
    );
  }
  own = headers;
  const state = await permitted();
  if (state !== 'on') return state;
  const at = { server: href, endpoint: kept()?.endpoint ?? name() };
  await signUp(at);
  localStorage.setItem(ON, JSON.stringify(at));
  void begin(at);
  return 'on';
}
export async function renewPush({ headers }: PushServer): Promise<PushState> {
  const at = kept();
  if (!MAY) return 'unsupported';
  if (system === 'macos' && Notice.permission === 'denied') return 'refused';
  if (at === undefined) return 'off';
  own = headers;
  void begin(at);
  try {
    await signUp(at);
  } catch (error) {
    console.warn('okeru: this app was not signed up again', error);
  }
  return 'on';
}
export async function stopPush(): Promise<PushSubscriptionJSON | undefined> {
  const at = kept();
  listening?.abort();
  localStorage.removeItem(ON);
  if (at === undefined) return undefined;
  await say(at, 'DELETE').catch(console.warn);
  return { endpoint: at.endpoint };
}
