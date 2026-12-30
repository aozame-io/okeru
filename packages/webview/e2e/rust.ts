/** The page calls functions in Rust, and Rust calls functions of the page, in a real window: `mise run test:window -- rust rustPage rustDev`. Needs `cargo`. */
import { cp } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { open as Open } from '../src/test';
import {
  answerLate,
  leaveBytes,
  notFinite,
  signalled,
  twice,
  call,
  callOld,
  calledBack,
  many,
  readLaunched,
  readOther,
  slow,
  stopping,
  streams,
  waitAndGo,
  withBytes,
  withinValue,
} from './sample/rust/page';
import { errorLogOf } from './with/errorLogOf';
import { make } from './with/made';

await using made = await make();
const { folder } = made;
const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};
await cp(join(import.meta.dir, 'sample/rust'), join(folder, 'helper'), {
  recursive: true,
  filter: (path) => !/[/\\]target$/u.test(path),
});
const manifest = Bun.file(join(folder, 'helper/Cargo.toml'));
const crate = await manifest.text();
await manifest.write(crate.replace('../../../rust', '../node_modules/@okeru/webview/rust'));
await made.run('helper', 'helper');
await Promise.all([
  Bun.write(
    join(folder, 'called/index.ts'),
    "import * as helper from '@okeru/helper'; Object.assign(globalThis, { helper });",
  ),
  Bun.write(
    join(folder, 'called/index.html'),
    '<h1>Called</h1><script type="module" src="./index.ts"></script>',
  ),
  Bun.write(join(folder, 'called/other.html'), '<h1>Other</h1>'),
]);
await Bun.build({
  entrypoints: [join(folder, 'called/index.html')],
  outdir: join(folder, 'plain'),
});
await Bun.write(join(folder, 'plain/manifest.webmanifest'), '{ "name": "Plain" }');
const app = await made.cli(
  'plain',
  '--id',
  'io.example.plain',
  '--out',
  'rust',
  '--helper',
  'helper',
  '--error-log',
);
const { open } = (await import(join(folder, 'node_modules/@okeru/webview/dist/test.js'))) as {
  open: typeof Open;
};

const file = join(folder, "メモ '1' &.txt");
await Bun.write(file, 'from the disk');
const data = join(folder, 'kept');
{
  const env = { XDG_DATA_HOME: data, LOCALAPPDATA: data };
  await using opened = await open({ app, files: [file], env });
  const page = await opened.window();
  same('a value goes there and comes back, with bytes in it', await page.evaluate(withinValue), {
    text: 'a\n"牛乳"\u{2028}',
    longName: 2 ** 40,
    picture: [1, 2],
  });
  same('nothing is nothing', await page.evaluate(call, 'sayNothing'), null);
  const MB = 1024 * 1024;
  const sizes = [0, 1, MB, MB + 1, 9 * MB, 30 * MB + 7];
  same(
    'bytes of any size',
    await page.evaluate(withBytes, sizes),
    sizes.map(() => true),
  );
  same('many at once', await page.evaluate(many, 500), true);
  same('it reads what the person has chosen', await page.evaluate(readLaunched), ['from the disk']);
  same('no other file gets there', await page.evaluate(readOther), [
    'NotAllowedError',
    'TypeError',
    'TypeError',
  ]);
  same('it says why it cannot', await page.evaluate(call, 'fail', 'no'), 'Error: no');
  same(
    'what does not fit is named',
    await page.evaluate(call, 'fail', 3),
    'Error: `why` does not fit: invalid type: integer `3`, expected a string',
  );
  same(
    'a type of its own says which values it takes',
    [
      await page.evaluate(call, 'widths', 1, { width: 8192 }),
      await page.evaluate(call, 'widths', 0, { width: 1 }),
      await page.evaluate(call, 'widths', 1, { width: 9000 }),
      await page.evaluate(call, 'widths', 1.5, { width: 1 }),
      await page.evaluate(call, 'widths', '1', { width: 1 }),
      await page.evaluate(notFinite),
    ],
    [
      8193,
      'Error: `one` does not fit: 0 is not from 1 to 8192',
      'Error: `size` does not fit: 9000 is not from 1 to 8192',
      'Error: `one` does not fit: invalid type: floating point `1.5`, expected u32',
      'Error: `one` does not fit: invalid type: string "1", expected u32',
      'TypeError: Rust gets only finite numbers, and not NaN',
    ],
  );
  same(
    'one that panics does not end the others',
    await page.evaluate(call, 'panics'),
    'Error: the helper has panicked: on purpose',
  );
  same('what it prints is no answer', await page.evaluate(call, 'print'), true);
  same('streams go both ways', await page.evaluate(streams), {
    twice: 'hello',
    length: 20_000_000,
    steps: ['begun', { read: { soFar: 1 } }, { read: { soFar: 2 } }],
    failed: 'Error: it went wrong',
  });
  same('who sends waits for who reads', await page.evaluate(slow), {
    isHeld: true,
    isStopped: true,
    first: [1, 1, 1],
    isFew: true,
    isCancelled: true,
  });
  same('the signal ends the stream, too', await page.evaluate(signalled), [3, 'Error: enough']);
  same('a call can be stopped', await page.evaluate(stopping), ['Error: enough', 1]);
  same('what nobody takes any more holds nothing up', await page.evaluate(leaveBytes), true);
  same(
    'a stream is read once',
    await page.evaluate(twice),
    'TypeError: somebody else reads this stream already',
  );
  same('Rust calls the page', await page.evaluate(calledBack), {
    before: 'Error: the page has not said what shorten does',
    during: { text: '123!', longName: null, picture: null },
    failed: 'Error: not today',
    told: ['one', 'two'],
    other: ['one'],
    loaded: 3000,
  });
  same('lines are not for this one', await page.evaluate(callOld), 'NotAllowedError');
  const first = await page.evaluate(call, 'process');
  await page.evaluate(waitAndGo);
  await Bun.sleep(1500);
  same('it hears when the page is loaded again', await page.evaluate(call, 'howManyStopped'), 2);
  same('and what sends to nobody ends', await page.evaluate(call, 'stays'), false);
  same('and stays', await page.evaluate(call, 'process'), first);
  same(
    'the page is told that it has ended',
    await page.evaluate(call, 'end'),
    'InvalidStateError: the helper of the app has ended',
  );
  same('it begins again', (await page.evaluate(call, 'process')) !== first, true);
  same('an answer goes only to who has asked', await page.evaluate(answerLate), [
    'InvalidStateError: the helper of the app has ended',
    { text: 'newer', longName: null, picture: null },
  ]);
}
// A Mac keeps it elsewhere, under a name that only `open` knows
if (process.platform !== 'darwin') {
  const [log = ''] = await Array.fromAsync(new Bun.Glob('*/errors.log').scan({ cwd: data }));
  const all = await errorLogOf(join(data, dirname(log)));
  const ended = all.find(({ title }) => title === 'The helper crashed or failed');
  same('why it has ended is written down', /: 3$/mu.test(ended?.text ?? ''), true);
}
if (problems.length > 0) {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
