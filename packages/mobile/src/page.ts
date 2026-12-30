/**
 * What the app adds to a page before anything else runs in it: what the web views of the systems lack, and the browsers have. An app that
 * works as an installed web app needs no line of code for it. Not for the pages that are shown inside the page: `pack.ts` sees to it.
 */
import { tableIn } from '../../core/src/shape';

type Said = { name: 'save'; file: string; type: string; data: string } | Shared | Awake;
type Shared = { name: 'share'; text: string; title?: string };
type Awake = { name: 'awake'; on: boolean };

type Handler = { postMessage: (said: Said) => Promise<unknown> };
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the app puts it there, and a page that has none is on Android
const apple = (globalThis as { webkit?: { messageHandlers?: { okeru?: Handler } } }).webkit
  ?.messageHandlers?.okeru;

/** Tells the app on Android that this page has no port yet. A page of another site that is shown inside cannot write it here. */
const WAITS = 'okeruWaits';

/** The app on Android gives the page alone a port, and no page that is shown inside it. */
function onAndroid(): (said: Said) => Promise<unknown> {
  const waiting = new Map<number, (isDone: boolean) => void>();
  const port = new Promise<MessagePort>((resolve) => {
    const take = (event: MessageEvent): void => {
      const [given] = event.ports;
      // What another page sends has a source
      if (event.source !== null || event.data !== 'okeru' || given === undefined) return;
      event.stopImmediatePropagation();
      removeEventListener('message', take);
      Reflect.deleteProperty(globalThis, WAITS);
      given.addEventListener('message', ({ data }) => {
        const { id, done } = tableIn(String(data));
        if (typeof id !== 'number') return;
        waiting.get(id)?.(done === true);
        waiting.delete(id);
      });
      given.start();
      resolve(given);
    };
    addEventListener('message', take);
  });
  Reflect.set(globalThis, WAITS, true);
  void fetch('/~okeru/hello');
  let last = 0;
  return async (said) => {
    const to = await port;
    last += 1;
    const id = last;
    return new Promise<boolean>((resolve) => {
      waiting.set(id, resolve);
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a port has no origin
      to.postMessage(JSON.stringify({ ...said, id }));
    });
  };
}
// oxlint-disable-next-line unicorn/require-post-message-target-origin -- it goes to the app
const ask = apple === undefined ? onAndroid() : (said: Said) => apple.postMessage(said);

const add = (to: object, name: string, value: unknown): void => {
  Object.defineProperty(to, name, { value, configurable: true, writable: true });
};

/** A download asks where to: a web view has no list of downloads, and the person would not find it. */
async function download({ href, download: name }: HTMLAnchorElement): Promise<void> {
  const answer = await fetch(href);
  const blob = await answer.blob();
  const address = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    });
    reader.addEventListener('error', () => {
      reject(reader.error ?? new Error('the file cannot be read'));
    });
    reader.readAsDataURL(blob);
  });
  await ask({
    name: 'save',
    file: name === '' ? 'download' : name,
    type: /^[^;]+\/[^;]+/u.exec(blob.type)?.[0] ?? 'application/octet-stream',
    data: address.slice(address.indexOf(',') + 1),
  });
}
const isDownload = (link: HTMLAnchorElement): boolean =>
  link.hasAttribute('download') &&
  (/^(?:blob|data):/u.test(link.href) || link.origin === location.origin);
// oxlint-disable-next-line typescript/unbound-method -- it is called for the link that was clicked, below
const { click } = HTMLAnchorElement.prototype;
/** Also for a link that is on no page, which tells nobody that it was clicked. */
add(HTMLAnchorElement.prototype, 'click', function onClick(this: HTMLAnchorElement): void {
  if (isDownload(this) && !this.isConnected) void download(this);
  else click.call(this);
});
addEventListener('click', (event) => {
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (event.defaultPrevented || link === null || !isDownload(link)) return;
  event.preventDefault();
  void download(link);
});

/** Text and addresses. The web view of Android has nothing to share with, and that of an iPhone has it all. */
async function share(data: ShareData = {}): Promise<void> {
  const { title, text, url, files } = data;
  const parts = [text, url === undefined ? undefined : new URL(url, location.href).href];
  const all = parts.filter((part) => part !== undefined).join('\n');
  if ((files?.length ?? 0) > 0 || (all === '' && title === undefined))
    throw new TypeError('there is nothing here that can be shared');
  await ask({
    name: 'share',
    text: all === '' ? (title ?? '') : all,
    ...(title === undefined ? {} : { title }),
  });
}

/** Keeps the screen on, as `navigator.wakeLock` of the browsers does. */
class Lock extends EventTarget {
  static readonly held = new Set<Lock>();
  readonly type = 'screen';
  released = false;
  onrelease: ((event: Event) => void) | null = null;

  static async request(): Promise<Lock> {
    if (document.visibilityState !== 'visible')
      throw new DOMException('the page is not seen', 'NotAllowedError');
    const lock = new Lock();
    Lock.held.add(lock);
    await ask({ name: 'awake', on: true });
    return lock;
  }
  async release(): Promise<void> {
    if (this.released) return;
    this.released = true;
    Lock.held.delete(this);
    if (Lock.held.size === 0) await ask({ name: 'awake', on: false });
    const event = new Event('release');
    this.onrelease?.(event);
    this.dispatchEvent(event);
  }
}

const system = apple === undefined ? 'android' : 'ios';
add(globalThis, 'okeruApp', system);
// As in an app that was put on the home screen. `@okeru/pwa` then does not offer to install it
add(navigator, 'standalone', true);
if (!('share' in navigator)) {
  add(navigator, 'share', share);
  add(navigator, 'canShare', ({ files }: ShareData = {}) => (files?.length ?? 0) === 0);
}
// Android has none. That of an iPhone refuses until the person has touched the page, which a page on a wall never is
add(navigator, 'wakeLock', { request: () => Lock.request() });
// The page before this one may have left it on
void ask({ name: 'awake', on: false });
// The browsers let go of it when the page is not seen, and pages ask again
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') Lock.held.forEach((lock) => void lock.release());
});
// There is nothing to keep for when there is no network: the page is on the device
Reflect.deleteProperty(Navigator.prototype, 'serviceWorker');
