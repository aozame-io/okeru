/** Asks for notifications, and signs up for what the server pushes. */
import { isText, jsonIn, tableOf } from '../../../core/src/shape';
import { besideManifest } from './beside';
import { openedAsApp } from './opened';
import { byHand } from './way';
import { appWindow } from './window';

const same = (key: ArrayBuffer | null | undefined, wanted: Uint8Array): boolean => {
  if (key === null || key === undefined || key.byteLength !== wanted.length) return false;
  return new Uint8Array(key).every((byte, at) => byte === wanted[at]);
};

const bytesOf = (key: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(
    atob(key.replaceAll('-', '+').replaceAll('_', '/')),
    (letter) => letter.codePointAt(0) ?? 0,
  );

/**
 * 'on' and 'off', or why it cannot be turned on. 'refused' can only be changed in the settings of the browser. 'install'
 * is an iPhone or iPad, where the app has to be on the Home Screen first, or a page inside another app, such as LINE.
 */
export type PushState = 'on' | 'off' | 'refused' | 'install' | 'unsupported';

export type PushServer = {
  /** Where `answer` of `@okeru/pwa/push` is on the server. */
  server?: string;
  /** Sent along to the server, such as `authorization` where the app has no cookies. */
  headers?: Readonly<Record<string, string>>;
};
export type RenewOptions = Pick<PushServer, 'headers'>;

const SERVER = '/okeru-push';
/** Has the address of the server while notifications are on. */
const ON = 'okeru:push';

const isOnAt = (): string | undefined => {
  try {
    return localStorage.getItem(ON) ?? undefined;
  } catch {
    // The browser keeps nothing for this site
    return undefined;
  }
};
function remember(server: string | undefined): void {
  try {
    if (server === undefined) localStorage.removeItem(ON);
    else localStorage.setItem(ON, server);
  } catch {
    // As above. It is asked again the next time then
  }
}

/** Whether this browser can be pushed to. On an iPhone only an installed app can. */
export const canPush = (): boolean =>
  typeof document !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in globalThis &&
  'Notification' in globalThis &&
  // The window of @okeru/webview on Windows has all of these, and nothing ever comes
  appWindow() === undefined;

export const whyNot = (): PushState => {
  if (typeof document === 'undefined' || openedAsApp()) return 'unsupported';
  const way = byHand();
  return way === 'ios' || way === 'browser' ? 'install' : 'unsupported';
};

async function subscribed(
  { pushManager }: ServiceWorkerRegistration,
  key: string,
): Promise<PushSubscriptionJSON> {
  const applicationServerKey = bytesOf(key);
  const before = await pushManager.getSubscription();
  if (before !== null) {
    if (same(before.options.applicationServerKey, applicationServerKey)) return before.toJSON();
    await before.unsubscribe();
  }
  const now = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  return now.toJSON();
}

const say = (
  server: string,
  method: string,
  device: PushSubscriptionJSON,
  headers: PushServer['headers'] = {},
): Promise<Response> =>
  fetch(server, {
    method,
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(device),
  });

async function keyOf(server: string): Promise<string> {
  const answer = await fetch(server);
  const said: unknown = answer.ok ? await jsonIn(answer).catch(() => undefined) : undefined;
  const { key } = tableOf(said);
  if (isText(key)) return key;
  throw new Error(
    `okeru: ${server} did not answer with a key (${String(answer.status)}). The server is to pass it on to answer() of @okeru/pwa/push`,
  );
}

/** Also where there is one: that of the development server goes away until the person has allowed notifications. */
export async function startWorker(): Promise<ServiceWorkerRegistration> {
  const { serviceWorker } = navigator;
  const before = await serviceWorker.getRegistration();
  const worker = before?.active?.scriptURL ?? besideManifest();
  try {
    await serviceWorker.register(worker, { updateViaCache: 'none' });
  } catch (error) {
    throw new Error(
      `okeru: notifications need ${worker}. While developing, run \`okeru clean\` before the server starts`,
      { cause: error },
    );
  }
  return serviceWorker.ready;
}

async function signUp(server: string, headers: PushServer['headers']): Promise<void> {
  const key = await keyOf(server);
  const device = await subscribed(await startWorker(), key);
  const { ok, status } = await say(server, 'POST', device, headers);
  if (!ok) throw new Error(`okeru: ${server} did not keep this device (${String(status)})`);
  remember(server);
}

async function give(key: string): Promise<PushSubscriptionJSON | undefined> {
  if (!canPush()) return undefined;
  if ((await Notification.requestPermission()) !== 'granted') return undefined;
  const { serviceWorker } = navigator;
  if ((await serviceWorker.getRegistration()) === undefined) {
    throw new Error('okeru: call startPwa() before startPush()');
  }
  return subscribed(await serviceWorker.ready, key);
}

async function turnOn(options: PushServer): Promise<PushState> {
  const inWindow = appWindow()?.startPush;
  if (inWindow !== undefined) return inWindow(options);
  const { server = SERVER, headers } = options;
  if (!canPush()) return whyNot();
  // Before anything else is waited for: Safari only asks right after a press
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'refused' : 'off';
  await signUp(server, headers);
  return 'on';
}

/**
 * Asks the person for notifications, and signs this device up at the server, which has `@okeru/pwa/push`. Call it from a
 * press on a button. It throws when the server does not answer.
 */
export function startPush(options?: PushServer): Promise<PushState>;
/**
 * For a server that does it in another way: gives what it needs to push to this device, or undefined when that is not
 * possible or not wanted. `key` is the server's public VAPID key.
 *
 * Browsers change the address of a device now and then, so call it again whenever the app opens and
 * `Notification.permission` is 'granted'. It does not ask a second time.
 */
export function startPush(key: string): Promise<PushSubscriptionJSON | undefined>;
export function startPush(
  given: string | PushServer = {},
): Promise<PushState | PushSubscriptionJSON | undefined> {
  return isText(given) ? give(given) : turnOn(given);
}

/**
 * Says whether notifications are on, and never asks for them. Call it whenever the app opens: browsers change the
 * address of a device now and then, and this tells the server the one of today. In a window of `@okeru/webview` it also begins to listen.
 */
export async function renewPush({ headers }: RenewOptions = {}): Promise<PushState> {
  const inWindow = appWindow()?.renewPush;
  if (inWindow !== undefined) return inWindow(headers === undefined ? {} : { headers });
  if (!canPush()) return whyNot();
  if (Notification.permission === 'denied') return 'refused';
  const server = isOnAt();
  if (server === undefined || Notification.permission !== 'granted') return 'off';
  try {
    await signUp(server, headers);
  } catch (error) {
    // Without a network, for example. The address of last time still stands
    console.warn('okeru: this device was not signed up again', error);
  }
  return 'on';
}

/** Ends the pushes to this device, and gives what the server can forget. One with `@okeru/pwa/push` is told. */
export async function stopPush(): Promise<PushSubscriptionJSON | undefined> {
  const inWindow = appWindow()?.stopPush;
  if (inWindow !== undefined) return inWindow();
  if (!canPush()) return undefined;
  const server = isOnAt();
  remember(undefined);
  const found = await navigator.serviceWorker.getRegistration();
  const before = await found?.pushManager.getSubscription();
  if (before === null || before === undefined) return undefined;
  await before.unsubscribe();
  const device = before.toJSON();
  // Where this does not come through, the server hears from the push service that the device is gone
  if (server !== undefined) await say(server, 'DELETE', device).catch(console.warn);
  return device;
}
