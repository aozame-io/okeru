/** The page of an app talks to a program that comes with it, in its real window: `mise run test:window -- helper`. */
import { dirname, join } from 'node:path';

import type { open as Open } from '../src/test';
import { make } from './with/made';

const LONGEST = 30_000;
await using made = await make();
const { folder } = made;
const SLOW = 1500;
/** So many seconds a call takes that has to be waited for. A web view must not give up on it. */
const LONG = Number(process.env['LONG'] ?? 0);
const helper = join(folder, 'build/works');
await Bun.build({
  entrypoints: [join(import.meta.dir, 'sample/helper/helper.ts')],
  compile: { outfile: helper },
});
// That of the others writes into the file that it is opened with
await Promise.all([
  Bun.write(join(folder, 'plain/index.html'), '<h1>Plain</h1>'),
  Bun.write(join(folder, 'plain/letters.txt'), 'abc'),
  Bun.write(join(folder, 'plain/manifest.webmanifest'), '{ "name": "Plain" }'),
]);
const args = ['plain', '--id', 'io.example.plain'];
const app = await made.cli(...args, '--out', 'helped', '--helper', 'build/works');
const without = await made.cli(...args, '--out', 'alone');
const { open } = (await import(join(folder, 'node_modules/@okeru/webview/dist/test.js'))) as {
  open: typeof Open;
};

const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};
const isThere = (id: number): boolean => {
  try {
    return process.kill(id, 0);
  } catch {
    return false;
  }
};
async function goes(id: number, until = Date.now() + LONGEST): Promise<boolean> {
  if (!isThere(id)) return true;
  if (Date.now() > until) return false;
  await Bun.sleep(100);
  return goes(id, until);
}

/** What `callHelper()` of `@okeru/webview/page` calls. These run in the page. */
type Own = {
  okeruWindow: {
    callHelper: (name: string, value?: unknown, files?: readonly object[]) => Promise<unknown>;
  };
  launchQueue: { setConsumer: (consumer: (launch: { files: object[] }) => void) => void };
};
const call = async (name: string, value?: unknown): Promise<unknown> => {
  try {
    return await (globalThis as unknown as Own).okeruWindow.callHelper(name, value);
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : 'nothing';
  }
};
const readLaunched = async (): Promise<unknown> => {
  const { okeruWindow, launchQueue } = globalThis as unknown as Own;
  const files = await new Promise<object[]>((resolve) => {
    launchQueue.setConsumer((launch) => resolve(launch.files));
  });
  return okeruWindow.callHelper('read', null, files);
};
const callWithFiles = async (files: object[]): Promise<string> => {
  try {
    await (globalThis as unknown as Own).okeruWindow.callHelper('read', null, files);
    return 'it was read';
  } catch (error) {
    return error instanceof Error ? error.name : 'nothing';
  }
};
/** The page is asked for it later: the test itself would not wait for so long. */
const callAndKeep = (count: number, time: number): void => {
  const { callHelper } = (globalThis as unknown as Own).okeruWindow;
  const keep = async (): Promise<void> => {
    const all = Array.from({ length: count }, () => callHelper('wait', time));
    Object.assign(globalThis, { kept: await Promise.allSettled(all) });
  };
  void keep();
};
const kept = (): unknown => (globalThis as { kept?: unknown }).kept;
/** Many at once, and the files of the page do not have to wait for them. */
const callMany = async (count: number, time: number): Promise<[boolean, unknown[]]> => {
  const { callHelper } = (globalThis as unknown as Own).okeruWindow;
  let answered = 0;
  const all = Array.from({ length: count }, async (_, at) => {
    const value = await callHelper('wait', time + at);
    answered += 1;
    return value;
  });
  const letters = await fetch('/letters.txt');
  await letters.text();
  const isFirst = answered === 0;
  return [isFirst, await Promise.all(all)];
};

const file = join(folder, "メモ '1' &.txt");
await Bun.write(file, 'from the disk');
let last = 0;
{
  await using opened = await open({ app, files: [file] });
  const page = await opened.window();
  const value = { text: 'a\n"牛乳"\u{2028}', numbers: [1, -2.5, null], no: false };
  same('a value goes there and comes back', await page.evaluate(call, 'echo', value), value);
  same('nothing is nothing', await page.evaluate(call, 'echo'), null);
  same('it reads what the person has chosen', await page.evaluate(readLaunched), ['from the disk']);
  same(
    'no other file gets there',
    [
      await page.evaluate(callWithFiles, [{ number: 99 }]),
      await page.evaluate(callWithFiles, [{ path: '/etc/passwd' }]),
      await page.evaluate(callWithFiles, [{ number: '/etc/passwd' }]),
    ],
    ['NotAllowedError', 'TypeError', 'TypeError'],
  );
  same('it says why it cannot', await page.evaluate(call, 'fly'), 'Error: there is no fly');
  const first = await page.evaluate(call, 'who');
  same('it stays', await page.evaluate(call, 'who'), first);
  const began = performance.now();
  const count = 30;
  const wanted = Array.from({ length: count }, (_, at) => SLOW + at);
  same('many are answered at once', await page.evaluate(callMany, count, SLOW), [true, wanted]);
  same('none waits for another', performance.now() - began < SLOW * 3, true);
  if (LONG > 0) {
    await page.evaluate(callAndKeep, count, LONG * 1000);
    await Bun.sleep(LONG * 1000 + 2000);
    same(
      `it is waited for, for ${String(LONG)} s`,
      await page.evaluate(kept),
      wanted.map(() => ({ status: 'fulfilled', value: LONG * 1000 })),
    );
  }
  same(
    'the page is told that it has ended',
    await page.evaluate(call, 'end'),
    'InvalidStateError: the helper of the app has ended',
  );
  last = Number(await page.evaluate(call, 'who'));
  same('it begins again', last > 0 && last !== first, true);
}
same('it ends with the app', await goes(last), true);
{
  await using opened = await open({ app: without });
  const page = await opened.window();
  const said = String(await page.evaluate(call, 'who'));
  same('an app without one has none', said.split(':')[0], 'NotAllowedError');
}
if (process.platform === 'darwin') {
  const { exitCode } = await Bun.$`codesign --verify --deep --strict ${app}`.nothrow();
  same('the signature of the app is whole', exitCode, 0);
} else {
  const names = await Array.fromAsync(new Bun.Glob('*-helper*').scan(dirname(app)));
  same('it lies beside the window', names.length, 1);
}
if (problems.length > 0) {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
