import {
  type Change,
  chooseFiles,
  chooseFolder,
  copy,
  deleteForever,
  forget,
  infoOf,
  listFolder,
  makeFolder,
  move,
  moveToTrash,
  openFile,
  openFolder,
  pathOf,
  placeOf,
  readFile,
  readFiles,
  readText,
  remembered,
  showInFolder,
  streamFile,
  watchFolder,
  writeFile,
} from '../../src/files';
import { type Handle, write } from './file';

/** The name of what went wrong. */
async function wrong(task: () => Promise<unknown>): Promise<string> {
  try {
    await task();
    return 'nothing';
  } catch (error) {
    return error instanceof Error ? error.name : String(error);
  }
}
const text = (bytes: Uint8Array | null | undefined): string | null =>
  bytes ? new TextDecoder().decode(bytes) : null;
/** Where the file is that the app was opened with, and how a path goes on there. */
async function placeOfTest(handle: Handle): Promise<(name: string) => string> {
  const path = await pathOf(handle as unknown as FileSystemFileHandle);
  const folder = path?.slice(0, -handle.name.length) ?? '';
  // Also with the other line on Windows
  return (name) => folder + name;
}
/** Calls it until it gives something, or for ten seconds. */
async function until(look: () => boolean, left = 200): Promise<boolean> {
  if (look() || left === 0) return look();
  await new Promise((resolve) => {
    setTimeout(resolve, 50);
  });
  return until(look, left - 1);
}

async function readAndWrite(at: (name: string) => string): Promise<object> {
  const file = at('work/メモ.txt');
  const first = await writeFile(file, 'one');
  const second = await writeFile(file, new Blob(['two']), { unlessChangedSince: first });
  await writeFile(file, new TextEncoder().encode('+three'), { append: true });
  const late = await wrong(() => writeFile(file, 'late', { unlessChangedSince: second - 1 }));
  await makeFolder(at('work/a/b'));
  await copy(file, at('work/a/b/c.txt'));
  await copy(at('work/a'), at('work/d'));
  await move(at('work/d/b/c.txt'), at('work/d/e.txt'));
  await deleteForever(at('work/a'));
  await writeFile(at('work/okeru-thrown.txt'), 'thrown away by the test');
  await moveToTrash(at('work/okeru-thrown.txt'));
  const together = await readFiles([file, at('secret.txt'), at('look/a.txt')]);
  const list = await listFolder(at('work'), { deep: true, skip: ['many'] });
  const info = await infoOf(file);
  return {
    late,
    text: await readText(file),
    part: text(await readFile(file, { from: 3, length: 3 })),
    list: list.map(({ path }) => path.slice(at('work/').length).replaceAll('\\', '/')).toSorted(),
    info: [info?.name, info?.kind, info?.size, info?.isLink],
    isNew: Math.abs((info?.modified ?? 0) - Date.now()) < 60_000,
    missing: await infoOf(at('work/none')),
    together: together.map(text),
    taken: await wrong(() => move(file, at('work/d/e.txt'))),
  };
}
async function refused(at: (name: string) => string): Promise<object> {
  const tasks: Record<string, () => Promise<unknown>> = {
    readSecret: () => readText(at('secret.txt')),
    infoOfSecret: () => infoOf(at('secret.txt')),
    infoOfNone: () => infoOf(at('none.txt')),
    showSecret: () => showInFolder(at('secret.txt')),
    trashLook: () => moveToTrash(at('look/a.txt')),
    listAbove: () => listFolder(at('')),
    writeLook: () => writeFile(at('look/a.txt'), ''),
    deleteLook: () => deleteForever(at('look/a.txt')),
    moveOut: () => move(at('work/メモ.txt'), at('out.txt')),
    wayUp: () => readText(at('work/../secret.txt')),
    // The app itself
    writeApp: () => writeFile(at('app/okeru.json'), '{}'),
  };
  const names = await Promise.all(
    Object.entries(tasks).map(async ([name, task]) => [name, await wrong(task)]),
  );
  // Without the word that the window gives to the page
  const body = JSON.stringify({ do: 'place', name: 'home' });
  const { status } = await fetch('/~okeru/disk', { method: 'POST', body });
  return Object.assign(Object.fromEntries(names) as object, { withoutWord: status });
}
async function asHandles(at: (name: string) => string): Promise<object> {
  const work = await openFolder(at('work'));
  const made = await work.getFileHandle('handle.txt', { create: true });
  const into = await made.createWritable();
  await into.write('by handle');
  await into.close();
  const look = await openFolder(at('look'));
  const file = await openFile(at('look/a.txt'));
  const read = await file.getFile();
  const path = await pathOf(made);
  return {
    path: path === at('work/handle.txt').replaceAll('/', at('').at(-1) ?? '/'),
    text: await readText(at('work/handle.txt')),
    look: await read.text(),
    writeLook: await wrong(async () => {
      const writing = await file.createWritable();
      await writing.write('no');
      await writing.close();
    }),
    makeInLook: await wrong(() => look.getFileHandle('new', { create: true })),
  };
}
async function changes(at: (name: string) => string): Promise<object> {
  const seen: Change[] = [];
  const stop = await watchFolder(at('work'), (news) => void seen.push(...news.changes), {
    skip: ['many'],
  });
  const has = (name: string, kind: Change['kind']): Promise<boolean> =>
    until(() =>
      seen.some((one) => one.kind === kind && one.path.replaceAll('\\', '/').endsWith(`/${name}`)),
    );
  await writeFile(at('work/many/skipped.txt'), '');
  await writeFile(at('work/new.txt'), '');
  const made = await has('new.txt', 'made');
  await makeFolder(at('work/sub'));
  await has('sub', 'made');
  await writeFile(at('work/sub/deep.txt'), '');
  const deep = await has('sub/deep.txt', 'made');
  await deleteForever(at('work/new.txt'));
  const gone = await has('new.txt', 'gone');
  stop();
  return {
    made,
    deep,
    gone,
    others: seen.filter(({ path }) => /skipped|\.part$/u.test(path)),
  };
}
/** In milliseconds. */
async function time(task: () => Promise<unknown>): Promise<number> {
  const start = performance.now();
  await task();
  return Math.round(performance.now() - start);
}
async function speed(at: (name: string) => string): Promise<object> {
  const large = new Uint8Array(200 * 1024 * 1024).fill(7);
  let streamed = 0;
  let listed = 0;
  let read = 0;
  // Whether the page can still draw while a large folder is read
  let longest = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    longest = Math.max(longest, performance.now() - last);
    last = performance.now();
  }, 5);
  const list = await time(async () => {
    const all = await listFolder(at('work/many'), { deep: true });
    listed = all.length;
    const files = all.filter(({ kind }) => kind === 'file').slice(0, 5000);
    const bytes = await time(async () => {
      const found = await readFiles(files.map(({ path }) => path));
      read = found.filter((one) => one !== null).length;
    });
    times['readFiles'] = bytes;
  });
  clearInterval(timer);
  times['list'] = list - (times['readFiles'] ?? 0);
  times['longestStop'] = Math.round(longest);
  times['watch'] = await time(async () => {
    const stop = await watchFolder(at('work/many'), () => undefined);
    stop();
  });
  times['write'] = await time(() => writeFile(at('work/large'), large));
  await writeFile(at('work/middle'), large.subarray(0, 20 * 1024 * 1024));
  times['readMiddle'] = await time(() => readFile(at('work/middle')));
  times['read'] = await time(() => readFile(at('work/large')));
  times['stream'] = await time(async () => {
    const count = new WritableStream<Uint8Array>({
      write: (piece) => void (streamed += piece.byteLength),
    });
    await streamFile(at('work/large')).pipeTo(count);
  });
  return { listed, read, streamed };
}
const times: Record<string, number> = {};

/** All of it, each part when ../disk.ts is ready for it. */
export async function tryDisk(handle: Handle): Promise<void> {
  const at = await placeOfTest(handle);
  const done: Record<string, unknown> = {};
  const parts = { readAndWrite, refused, asHandles, changes, speed };
  await Object.entries(parts).reduce(async (before, [name, part]) => {
    await before;
    await write(handle, JSON.stringify({ ...done, now: name }));
    done[name] = await part(at);
  }, Promise.resolve());
  const data = await placeOf('data');
  done['data'] = await wrong(() => writeFile(`${data ?? ''}/own.txt`, 'own'));
  const { promise, resolve } = Promise.withResolvers<unknown>();
  addEventListener(
    'keydown',
    () => {
      void (async () => {
        const path = await chooseFolder({ remember: true });
        const all = path === null ? [] : await listFolder(path);
        resolve(all.map(({ name }) => name));
      })();
    },
    { once: true },
  );
  await write(handle, JSON.stringify({ ...done, next: 'folder' }));
  done['chosen'] = await promise;
  await write(handle, JSON.stringify({ ...done, times, next: 'end' }));
}
/** The app is opened again, with no window to choose a folder. Or it is an app that does not say that it uses files. */
export async function tryRemembered(handle: Handle): Promise<void> {
  const found: Record<string, unknown> = {
    refused: await wrong(() => remembered()),
  };
  if (found['refused'] === 'nothing') {
    const [path = ''] = await remembered();
    const [file] = await listFolder(path);
    found['text'] = await readText(file?.path ?? '');
    await forget(path);
    const left = await remembered();
    found['left'] = left.length;
    found['forgotten'] = await wrong(() => listFolder(path));
  } else found['choose'] = await wrong(() => chooseFiles());
  await write(handle, JSON.stringify({ ...found, next: 'end' }));
}
