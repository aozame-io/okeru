import {
  canVerifyPerson,
  closeNotice,
  verifyPerson,
  deviceInfo,
  notify,
  startPush,
  stopPush,
  openApps,
  systemInfo,
  systemLoad,
} from '../../src/inPage';
import { pause, until, write, type Handle } from './file';
import { outcome } from './outcome';

/** As much of a folder as the page uses. `FileSystemDirectoryHandle` of the web has the same. */
type Folder = {
  readonly name: string;
  getFileHandle: (name: string, options?: { create: boolean }) => Promise<Handle>;
  getDirectoryHandle: (name: string, options?: { create: boolean }) => Promise<Folder>;
  removeEntry: (name: string, options?: { recursive: boolean }) => Promise<void>;
  resolve: (other: Handle | Folder) => Promise<string[] | null>;
  keys: () => AsyncIterable<string>;
};
declare const showDirectoryPicker: (options: { mode: 'readwrite' }) => Promise<Folder>;

async function tryFolder(folder: Folder): Promise<unknown> {
  const sub = await folder.getDirectoryHandle('中', { create: true });
  const file = await sub.getFileHandle('new.txt', { create: true });
  await write(file, 'in the folder');
  await folder.removeEntry('old.txt');
  const names = await Array.fromAsync(folder.keys());
  const there = await folder.getFileHandle('there.txt');
  const read = await there.getFile();
  const text = await read.text();
  return {
    names: names.toSorted(),
    text,
    way: await folder.resolve(file),
    outside: await sub.resolve(there),
    missing: await outcome(() => folder.getFileHandle('old.txt')),
    wrongKind: await outcome(() => folder.getFileHandle('中')),
    out: await outcome(() => folder.getFileHandle('../secret.txt')),
    full: await outcome(() => folder.removeEntry('中')),
  };
}

/** Text with a form and a picture, as the web puts them into the clipboard: the kinds that are there after it. */
async function tryRich(what: 'html' | 'picture'): Promise<unknown> {
  const canvas = new OffscreenCanvas(2, 2);
  canvas.getContext('2d')?.fillRect(0, 0, 2, 2);
  const picture = await canvas.convertToBlob({ type: 'image/png' });
  const text = (kind: string, said: string): Blob => new Blob([said], { type: kind });
  const kinds = async (item: Record<string, Blob>): Promise<unknown> => ({
    // A Mac may take it and still not let the page read it again
    written: await outcome(async () => {
      await navigator.clipboard.write([new ClipboardItem(item)]);
      return true;
    }),
    there: await outcome(async () => {
      const there = await navigator.clipboard.read();
      return there.flatMap(({ types }) => types).toSorted();
    }),
  });
  return kinds(
    what === 'picture'
      ? { 'image/png': picture }
      : {
          'text/html': text('text/html', '<b>太字</b>'),
          'text/plain': text('text/plain', '太字'),
        },
  );
}

/** Where the button of the notification leads. That window writes it down and closes itself. */
export const PRESSED = '#pressed';
/** `notify()`, with all that it can have. Only the desktop of the test presses the button (../notices.py), and on Windows it opens the program as a press does. */
async function tryNotice(): Promise<unknown> {
  // A Mac keeps it from one test to the next
  localStorage.removeItem('pressed');
  const state = await notify({
    title: '画面から',
    body: '1 < 2',
    icon: './icon.png',
    tag: 'new mail',
    buttons: [{ title: '開く', open: `./index.html${PRESSED}` }],
  });
  if (state !== 'on' || navigator.userAgent.includes('Macintosh')) return state;
  return until(() => localStorage.getItem('pressed') ?? undefined);
}
/** Two that wait for their time, of which one is taken back before. */
async function tryLater(): Promise<unknown> {
  const at = new Date(Date.now() + 2000);
  const states = [
    await notify({ title: 'あとで', tag: 'later', at }),
    await notify({ title: '出ない', tag: 'gone', at }),
  ];
  await closeNotice('gone');
  await pause(4000);
  return states;
}

/** From a server (../system.ts), which speaks with no page of another site. */
async function tryPush(): Promise<unknown> {
  const answer = await fetch('./manifest.webmanifest');
  const { push = 'http://127.0.0.1:1/' } = (await answer.json()) as { push?: string };
  const state = await startPush({ server: push });
  await pause(5000);
  await stopPush();
  return state;
}

/** Uses what the system has, each when ../system.ts is ready for it. */
export async function trySystem(handle: Handle): Promise<void> {
  const done: Record<string, unknown> = {};
  const step = async (name: string, task: () => Promise<unknown>): Promise<void> => {
    await write(handle, JSON.stringify({ ...done, next: name }));
    done[name] = await outcome(task);
  };
  await step('system', systemInfo);
  await step('device', deviceInfo);
  await step('load', systemLoad);
  await step('camera', async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    const tracks = stream.getTracks();
    tracks.forEach((track) => track.stop());
    return tracks.length;
  });
  // Nobody is here to show a finger, so where the system could ask, it is not asked
  await step('person', async () =>
    (await canVerifyPerson()) ? 'could be asked' : verifyPerson('try it'),
  );
  await step('location', async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    navigator.geolocation.getCurrentPosition(
      () => resolve('here'),
      ({ code, PERMISSION_DENIED }) => resolve(code === PERMISSION_DENIED ? 'refused' : 'unknown'),
    );
    return promise;
  });
  await step('copied', async () => navigator.clipboard.readText());
  // Only when the person has just pressed something, as the web wants it
  // Each with a key of its own: a Mac lets the page write once for each
  const rich = async (what: 'html' | 'picture'): Promise<unknown> => {
    const { promise, resolve } = Promise.withResolvers<unknown>();
    addEventListener('keydown', () => resolve(tryRich(what)), { once: true });
    return promise;
  };
  await step('html', () => rich('html'));
  await step('picture', () => rich('picture'));
  await step('copy', async () => navigator.clipboard.writeText('画面から'));
  await step('apps', async () => {
    // The test looks after the list first
    if (handle.name === 'system.txt') {
      const { promise, resolve } = Promise.withResolvers<unknown>();
      addEventListener('keydown', resolve, { once: true });
      await promise;
    }
    return openApps();
  });
  // What an app reads to know whether they are on, before it has asked
  await step('known', async () => Notification.permission);
  // An app asks when the person has turned them on
  await step('permission', async () => {
    const { promise, resolve } = Promise.withResolvers<unknown>();
    addEventListener(
      'keydown',
      () => {
        if ('Notification' in globalThis) void Notification.requestPermission().then(resolve);
        else resolve('none');
      },
      { once: true },
    );
    return promise;
  });
  let notice: Notification | undefined;
  await step('shown', async () => {
    if (done['permission'] !== 'granted') return done['permission'];
    const { promise, resolve } = Promise.withResolvers<string>();
    notice = new Notification('お知らせ', { body: '本文' });
    ['show', 'error'].forEach((type) => notice?.addEventListener(type, () => resolve(type)));
    return promise;
  });
  await step('clicked', async () => {
    if (done['shown'] !== 'show') return 'not shown';
    const { promise, resolve } = Promise.withResolvers<string>();
    notice?.addEventListener('click', () => resolve('click'));
    return promise;
  });
  await step('notice', tryNotice);
  await step('later', tryLater);
  await step('pushed', tryPush);
  const { promise, resolve } = Promise.withResolvers<unknown>();
  addEventListener(
    'keydown',
    () => {
      void (async () => {
        const task = async (): Promise<unknown> =>
          tryFolder(await showDirectoryPicker({ mode: 'readwrite' }));
        resolve(await outcome(task));
      })();
    },
    { once: true },
  );
  if (handle.name === 'system.txt') {
    await write(handle, JSON.stringify({ ...done, next: 'folder' }));
    done['folder'] = await promise;
  }
  await write(handle, JSON.stringify({ ...done, next: 'end' }));
}
