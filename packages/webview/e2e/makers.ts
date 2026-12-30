/**
 * Tests a small app as whoever made it would, with `@okeru/webview/test` as it is published: `mise run test:window -- makers`. Its window is
 * the real one.
 */
import { cp, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { open as Open } from '../src/test';
import { make } from './with/made';

const SAMPLE = join(import.meta.dir, 'sample');
await using made = await make();
const { folder } = made;
// Built with Vite, as it is written in the guide
await cp(join(SAMPLE, 'makers'), join(folder, 'notes-app'), { recursive: true });
await Promise.all([
  Bun.write(
    join(folder, 'notes-app/public/manifest.webmanifest'),
    JSON.stringify({ name: 'Notes', icons: [{ src: 'icon.png', sizes: '512x512' }] }),
  ),
  Bun.write(join(folder, 'notes-app/public/icon.png'), Bun.file(join(SAMPLE, 'icon.png'))),
  Bun.write(
    join(folder, 'notes-app/public/adds.js'),
    `onmessage = ({ data }) => {
      Atomics.add(new Int32Array(data.buffer), 0, 7);
      postMessage('done');
    };`,
  ),
  Bun.write(
    join(folder, 'notes-app/okeru.config.ts'),
    `import { defineConfig } from '@okeru/webview/config';
    export default defineConfig({ webview: { id: 'io.example.notes', allow: { threads: '' }, outdir: '../native-notes' } });`,
  ),
  Bun.write(
    join(folder, 'notes-app/vite.config.ts'),
    `import { webview } from '@okeru/webview/vite';
    export default { build: { target: 'esnext' }, plugins: [webview()] };`,
  ),
]);
// It answers requests in place of a server. In a browser it needs a service worker, which a window does not have
await Bun.write(
  join(folder, 'notes-app/mocks.ts'),
  `import { http, HttpResponse } from 'msw';
  import { setupWorker } from 'msw/browser';
  const worker = setupWorker(
    http.get('/api/word', () => HttpResponse.json('mocked')),
    http.get('https://api.example.com/word', () => HttpResponse.json('mocked far away')),
  );
  Object.assign(globalThis, { mock: () => worker.start({ quiet: true, onUnhandledRequest: 'bypass' }) });`,
);
const index = Bun.file(join(folder, 'notes-app/index.html'));
const written = await index.text();
await index.write(
  written.replace('<script', '<script type="module" src="./mocks.ts"></script><script'),
);
await Bun.$`${process.execPath} add vite@8.4.4 msw@3.0.13`.cwd(folder).quiet();
await Bun.$`${process.execPath} --bun x --no-install vite build`.cwd(join(folder, 'notes-app'));
const native = join(folder, 'native-notes');
const inside = await readdir(native);
const app = join(
  native,
  inside.find((name) => name.endsWith('.app')) ??
    (process.platform === 'win32' ? 'notes.exe' : 'notes'),
);
const { open } = (await import(join(folder, 'node_modules/@okeru/webview/dist/test.js'))) as {
  open: typeof Open;
};

const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};
const failure = async (task: () => Promise<unknown>): Promise<string> => {
  try {
    await task();
    return 'nothing failed';
  } catch (error) {
    return String(error);
  }
};
const whole = app.endsWith('.app') ? app : dirname(app);
/** All files of what is handed out. */
const print = async (): Promise<string> => {
  const names = await Array.fromAsync(
    new Bun.Glob('**/*').scan({ cwd: whole, followSymlinks: false }),
  );
  const files = await Promise.all(
    names
      .toSorted()
      .map(async (name) => `${name} ${Bun.hash(await Bun.file(join(whole, name)).bytes())}`),
  );
  return files.join('\n');
};

const before = await print();
const began = performance.now();
const list = (): string[] => [...document.querySelectorAll('li')].map((one) => one.textContent);
{
  await using opened = await open({ app });
  const page = await opened.window();
  console.error(
    `okeru-webview: the app is there after ${String(Math.round(performance.now() - began))} ms`,
  );
  same('it reads', await page.text('h1'), 'Notes');
  await page.fill('input', 'milk');
  await page.click('form button');
  await page.fill('input', '牛乳');
  await page.press('Enter');
  same('it writes and presses', await page.evaluate(list), ['milk', '牛乳']);
  same(
    'it gives and takes values',
    await page.evaluate((one: { a: number }, two: number) => one.a + two, { a: 1 }, 2),
    3,
  );

  const mocked = await page.evaluate(async () => {
    const { mock } = globalThis as unknown as { mock: () => Promise<unknown> };
    await mock();
    const answers = await Promise.all(
      ['/api/word', 'https://api.example.com/word'].map((url) => fetch(url)),
    );
    return Promise.all(answers.map((answer) => answer.json() as Promise<unknown>));
  });
  // It stays on, so that all below is also seen beside it
  same('MSW answers the page', mocked, ['mocked', 'mocked far away']);

  const shared = await page.evaluate(async () => {
    const worker = new Worker('/adds.js');
    const memory = new WebAssembly.Memory({ initial: 1, maximum: 2, shared: true });
    const { promise, resolve } = Promise.withResolvers<unknown>();
    worker.addEventListener('message', resolve);
    worker.addEventListener('error', resolve);
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker takes no origin
    worker.postMessage(memory);
    await promise;
    worker.terminate();
    return [typeof SharedArrayBuffer, new Int32Array(memory.buffer)[0]];
  });
  same('threads share their memory', shared, ['function', 7]);

  const file = join(folder, 'mine.txt');
  await Bun.write(file, 'one\ntwo');
  opened.choose(file);
  await page.click('#open');
  await page.text('#state', 'opened mine.txt');
  same('it opens a file', await page.evaluate(list), ['one', 'two']);
  const to = join(folder, 'saved.txt');
  opened.choose(to);
  await page.click('#save');
  await page.text('#state', 'saved saved.txt');
  same('it saves a file', await Bun.file(to).text(), 'one\ntwo');
  await page.click('#open');
  same('it cancels', await page.text('#state', 'Error'), 'AbortError');

  opened.choose(to);
  await page.evaluate(async () => {
    const { showSaveFilePicker: choose } = globalThis as unknown as {
      showSaveFilePicker: () => Promise<{
        createWritable: () => Promise<{
          write: (text: string) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }>;
    };
    const target = await choose();
    const save = async (text: string): Promise<string> => {
      const into = await target.createWritable();
      await into.write(text);
      try {
        await into.close();
        return 'saved';
      } catch (error) {
        return (error as Error).name;
      }
    };
    Object.assign(globalThis, { save });
  });
  const save = (text: string): Promise<string> =>
    page.evaluate(
      (one: string) =>
        (globalThis as unknown as { save: (all: string) => Promise<string> }).save(one),
      text,
    );
  same('it saves over what it chose', [await save('one'), await save('two')], ['saved', 'saved']);
  same('and is asked nothing', await page.said(), []);
  await Bun.write(to, 'of another app');
  same('it asks when another app has written', await save('three'), 'AbortError');
  same('what the other one wrote is there', await Bun.file(to).text(), 'of another app');
  await page.answer(true);
  same('it writes over it when told so', await save('three'), 'saved');
  same('and has it', await Bun.file(to).text(), 'three');
  const questions = await page.said();
  same('the person was asked twice', questions.length, 2);

  await page.click('#clear');
  await page.answer(true);
  same('it says no when nothing else is said', await page.evaluate(list), ['one', 'two']);
  await page.click('#clear');
  same('it says yes', await page.evaluate(list), []);
  same('it knows what was asked', await page.said(), ['Clear all notes?', 'Clear all notes?']);

  await page.fill('input', 'kept');
  await page.press('Enter');
  await page.evaluate(() => {
    Object.assign(globalThis, { isOld: true });
  });
  await page.click('#reload');
  same(
    'what comes next is for the new page',
    await page.evaluate(() => 'isOld' in globalThis),
    false,
  );
  same('it goes on after the page is loaded again', await page.text('li'), 'kept');
  await page.click('a');
  const other = await opened.window();
  same('it has the other window', await other.text('li'), 'kept');
  const missing = await failure(() => other.click('#nothing'));
  same('it says what is missing', missing, 'Error: there is no #nothing');
  await other.click('#quit');
  await page.click('#quit');
  same('the app ends by itself', await opened.ended, 0);
  const late = await failure(() => page.text('h1'));
  same('it says that nobody is there any more', late, 'Error: the app has ended');
}
{
  await using opened = await open({ app });
  const page = await opened.window();
  same('each time it begins with nothing', await page.evaluate(list), []);
}
{
  const own = join(folder, 'メモ');
  await Bun.write(join(own, 'sub/in it.txt'), 'read');
  await using opened = await open({ app });
  const page = await opened.window();
  opened.choose(own);
  const read = await page.evaluate(async () => {
    const { showDirectoryPicker } = globalThis as unknown as {
      showDirectoryPicker: () => Promise<FileSystemDirectoryHandle>;
    };
    const given = await showDirectoryPicker();
    const sub = await given.getDirectoryHandle('sub');
    const inIt = await sub.getFileHandle('in it.txt');
    const file = await inIt.getFile();
    const fresh = await given.getFileHandle('new.txt', { create: true });
    const into = await fresh.createWritable();
    await into.write('written');
    await into.close();
    const way = await given.resolve(fresh);
    const cancelled = await showDirectoryPicker().catch((error: unknown) => (error as Error).name);
    return [given.name, await file.text(), way, cancelled];
  });
  same('it chooses a folder, or none', read, ['メモ', 'read', ['new.txt'], 'AbortError']);
  same('it writes into the folder', await Bun.file(join(own, 'new.txt')).text(), 'written');
}
{
  const own = join(folder, 'a folder');
  await Bun.write(join(own, 'in it.txt'), 'read');
  await using opened = await open({ app, files: [own] });
  const page = await opened.window();
  const read = await page.evaluate(async () => {
    const { launchQueue } = globalThis as unknown as {
      launchQueue: {
        setConsumer: (hear: (one: { files: FileSystemDirectoryHandle[] }) => void) => void;
      };
    };
    const { promise, resolve } = Promise.withResolvers<FileSystemDirectoryHandle | undefined>();
    launchQueue.setConsumer(({ files: [first] }) => resolve(first));
    const given = await promise;
    const file = await given?.getFileHandle('in it.txt');
    const inIt = await file?.getFile();
    return [given?.kind, given?.name, await inIt?.text()];
  });
  same('it opens a folder that the app is opened with', read, ['directory', 'a folder', 'read']);
}
same('what is handed out is as it was', await print(), before);
if (problems.length === 0) console.error('okeru-webview: an app can be tested by who makes it');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
