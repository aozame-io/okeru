/** Asks for notifications, and signs up for what the server pushes. */

const same = (key: ArrayBuffer | null | undefined, wanted: Uint8Array): boolean => {
  if (key === null || key === undefined || key.byteLength !== wanted.length) return false;
  return new Uint8Array(key).every((byte, at) => byte === wanted[at]);
};

const bytesOf = (key: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(
    atob(key.replaceAll('-', '+').replaceAll('_', '/')),
    (letter) => letter.codePointAt(0) ?? 0,
  );

async function registered(): Promise<ServiceWorkerRegistration> {
  const found = await navigator.serviceWorker.getRegistration();
  if (found === undefined) throw new Error('okeru: call startPwa() before startPush()');
  return navigator.serviceWorker.ready;
}

/** Whether this browser can be pushed to. On an iPhone only an installed app can. */
export const canPush = (): boolean =>
  'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis;

/**
 * Asks the person for notifications, and gives what the server needs to push to this device, or undefined when that is
 * not possible or not wanted. `key` is the server's public VAPID key. Call it from a press on a button.
 *
 * Browsers change the address of a device now and then, so call it again whenever the app opens and
 * `Notification.permission` is 'granted'. It does not ask a second time.
 */
export async function startPush(key: string): Promise<PushSubscriptionJSON | undefined> {
  if (!canPush()) return undefined;
  // Before anything else is waited for: Safari only asks right after a press
  if ((await Notification.requestPermission()) !== 'granted') return undefined;
  const { pushManager } = await registered();
  const applicationServerKey = bytesOf(key);
  const before = await pushManager.getSubscription();
  if (before !== null) {
    if (same(before.options.applicationServerKey, applicationServerKey)) return before.toJSON();
    await before.unsubscribe();
  }
  const now = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  return now.toJSON();
}

/** Ends the pushes to this device, and gives what the server can forget. */
export async function stopPush(): Promise<PushSubscriptionJSON | undefined> {
  if (!canPush()) return undefined;
  const found = await navigator.serviceWorker.getRegistration();
  const before = await found?.pushManager.getSubscription();
  if (before === null || before === undefined) return undefined;
  await before.unsubscribe();
  return before.toJSON();
}
