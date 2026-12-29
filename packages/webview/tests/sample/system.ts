import { canVerifyPerson, verifyPerson } from '../../src/inPage';
import { write, type Handle } from './file';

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

const LONGEST = 20_000;
/** What came of it, or the name of what went wrong. */
async function outcome(task: () => Promise<unknown>): Promise<unknown> {
  const late = new Promise((resolve) => {
    setTimeout(() => resolve('nothing'), LONGEST);
  });
  try {
    return await Promise.race([task(), late]);
  } catch (error) {
    return error instanceof Error ? error.name : error;
  }
}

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

/** Uses what the system has, each when ../system.ts is ready for it. */
export async function trySystem(handle: Handle): Promise<void> {
  const done: Record<string, unknown> = {};
  const step = async (name: string, task: () => Promise<unknown>): Promise<void> => {
    await write(handle, JSON.stringify({ ...done, next: name }));
    done[name] = await outcome(task);
  };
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
  await step('copy', async () => navigator.clipboard.writeText('画面から'));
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
  if (handle.name !== 'system.txt')
    await step('passkey', async () => {
      if (!('PublicKeyCredential' in globalThis)) return `none at ${location.origin}, secure ${String(isSecureContext)}`;
      const can = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      const publicKey: PublicKeyCredentialCreationOptions = {
        challenge: new Uint8Array(32), rp: { name: 'a' }, user: { id: new Uint8Array(8), name: 'a', displayName: 'a' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      };
      const made = await navigator.credentials.create({ publicKey, signal: AbortSignal.timeout(6000) })
        .then(() => 'made', (error: unknown) => String(error));
      return { can, made, origin: location.origin };
    });
  await write(handle, JSON.stringify({ ...done, next: 'end' }));
}
