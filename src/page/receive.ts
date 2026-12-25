/** What comes from outside the app: what another app shared, and files opened with this one. */
/* oxlint-disable no-await-in-loop -- what came first is given first */
import { isStale, RECEIVED, receivedCache, type Fields } from '../received';

export type Received = {
  how: 'shared' | 'opened';
  title: string;
  text: string;
  /** Android has no place for an address and puts it into the text, so it is looked for there too. */
  url: string;
  files: File[];
  /** Of files that were opened, in the same order: with these the app can save into them. */
  handles: FileSystemFileHandle[];
};
type Listener = (received: Received) => unknown;
type LaunchQueue = {
  setConsumer: (take: (launch: { files?: readonly FileSystemHandle[] }) => void) => void;
};

let current: Listener | undefined;
const opened: FileSystemFileHandle[][] = [];
let consuming = false;

const addressIn = (text: string): string =>
  /https?:\/\/[^\s<>"「」（）、。]+/u.exec(text)?.[0] ?? '';

async function read(answer: Response): Promise<Received> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the worker wrote it
  const names = JSON.parse(decodeURIComponent(answer.headers.get(RECEIVED) ?? '{}')) as Fields;
  const form = await answer.formData();
  const textOf = (name: string | undefined): string => {
    const value = name === undefined ? null : form.get(name);
    return typeof value === 'string' ? value : '';
  };
  const text = textOf(names.text);
  const title = textOf(names.title);
  const files = (names.files ?? [])
    .flatMap((name) => form.getAll(name))
    // A form without a file has an empty one in its place
    .filter((file) => typeof file !== 'string')
    .filter(({ name, size }) => name !== '' || size > 0);
  const url = textOf(names.url) || addressIn(text) || addressIn(title);
  return { how: 'shared', title, text, url, files, handles: [] };
}

/** Gives what is there to the listener. It goes only after the listener is done, so that a failure loses nothing. */
async function give(): Promise<void> {
  const listener = current;
  if (listener === undefined) return;
  // oxlint-disable-next-line no-restricted-syntax -- more may be added while the listener is busy with one
  for (let handles = opened.shift(); handles !== undefined; handles = opened.shift()) {
    try {
      const files = await Promise.all(handles.map((handle) => handle.getFile()));
      // Stopped or replaced in the meantime
      if (current !== listener) {
        opened.unshift(handles);
        return;
      }
      await listener({ how: 'opened', title: '', text: '', url: '', files, handles });
    } catch (error) {
      console.error('okeru: a file that was opened was not taken', error);
    }
  }
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  if (registration === undefined) return;
  const name = receivedCache(registration.scope);
  if (!(await caches.has(name))) return;
  const store = await caches.open(name);
  // oxlint-disable-next-line no-restricted-syntax -- one after another, and stops when the listener is replaced
  for (const key of await store.keys()) {
    const answer = await store.match(key);
    if (answer === undefined) continue;
    if (isStale(key.url)) {
      await store.delete(key);
      continue;
    }
    if (current !== listener) return;
    try {
      await listener(await read(answer));
      await store.delete(key);
    } catch (error) {
      console.error('okeru: what was shared was not taken, and comes again', error);
    }
  }
}
let line: Promise<unknown> = Promise.resolve();
function giveNext(): void {
  const before = line;
  const turn = async (): Promise<void> => {
    await before;
    // Two tabs that open at once do not both take it
    await ('locks' in navigator ? navigator.locks.request('okeru:received', give) : give());
  };
  line = Promise.allSettled([turn()]);
}

/**
 * Calls the listener with what another app shared with this one (`share_target` in the manifest) and with files opened
 * with it (`file_handlers`), also when they came before this was called. One listener has it: a later one takes over.
 * What was shared stays until the listener is done, and comes again on the next visit when it throws, for up to a day. Returns the way to
 * stop.
 */
export function onReceived(listener: Listener): () => void {
  if (typeof document === 'undefined') return () => undefined;
  current = listener;
  if (!consuming && 'launchQueue' in globalThis) {
    consuming = true;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- not in the types of the DOM
    (globalThis as unknown as { launchQueue: LaunchQueue }).launchQueue.setConsumer(
      ({ files = [] }) => {
        // Every start of the app comes by here, most of them without a file
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- its kind says so
        const found = files.filter(({ kind }) => kind === 'file') as FileSystemFileHandle[];
        if (found.length === 0) return;
        opened.push(found);
        giveNext();
      },
    );
  }
  giveNext();
  return () => {
    if (current === listener) current = undefined;
  };
}
