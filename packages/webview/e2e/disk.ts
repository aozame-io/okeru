/**
 * Uses files and folders by where they are, from the page of an app that says so, and then from one that does not: `mise run test:window -- disk`.
 * It also says how long it takes with many files and with a large one.
 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { goThrough, hands, hasTitle, picture } from './with/hands';
import { found, make } from './with/made';

const FOLDERS = 100;
const FILES = 300;
/** In milliseconds, and far above what it takes: a computer of the CI may be slow. */
const LIMITS = {
  list: 10_000,
  readFiles: 10_000,
  write: 10_000,
  writePieces: 20_000,
  read: 10_000,
  stream: 20_000,
};

type Said = Record<string, unknown> & { next: 'end' };
const isEnd = (what: object): what is Said => 'next' in what && what.next === 'end';
const problems: unknown[] = [];
const expect = (said: Said, expected: Record<string, unknown>): void => {
  Object.entries(expected).forEach(([name, value]) => {
    if (!Bun.deepEquals(said[name], value))
      problems.push({ name, expected: value, said: said[name] });
  });
};

// Not among what is temporary: there a folder may have a second, short name on Windows, and there is no bin on Linux
const place = await mkdtemp(join(homedir(), 'okeru-disk-'));
const at = (name: string): string => join(place, name);
try {
  await Promise.all([
    Bun.write(at('look/a.txt'), 'look'),
    Bun.write(at('secret.txt'), 'secret'),
    Bun.write(at('選ぶ/chosen.txt'), 'chosen'),
    Bun.write(at('disk.txt'), ''),
    Bun.write(at('again.txt'), ''),
    Bun.write(at('closed.txt'), ''),
  ]);
  await Array.from({ length: FOLDERS }, (_, one) => at(`work/many/${String(one)}`)).reduce(
    async (before, folder) => {
      await before;
      await mkdir(folder, { recursive: true });
      const files = Array.from({ length: FILES }, (_, one) => join(folder, `${String(one)}.txt`));
      await Promise.all(files.map((file) => Bun.write(file, 'a few letters')));
    },
    Promise.resolve(),
  );
  {
    await using made = await make(['files'], {}, {}, () => [
      '--read',
      at('look'),
      '--write',
      at('work'),
    ]);
    const file = at('disk.txt');
    const first = made.open(file);
    try {
      await goThrough(file, [
        [
          'folder',
          async (isWaiting) => {
            await hands.press('a');
            await Bun.sleep(3000);
            await hasTitle('open');
            await hands.chooseFolder(at('選ぶ'), isWaiting);
          },
        ],
      ]);
      const said = await found(file, isEnd);
      console.error(Bun.inspect(said, { depth: 9 }));
      expect(said, {
        readAndWrite: {
          late: 'VersionError',
          text: 'two+three',
          part: '+th',
          list: ['d', 'd/b', 'd/e.txt', 'メモ.txt'],
          info: ['メモ.txt', 'file', 9, false],
          isNew: true,
          missing: undefined,
          together: ['two+three', null, 'look'],
          taken: 'InvalidModificationError',
        },
        inPieces: {
          text: '1か2か3か',
          during: ['before'],
          broken: 'RangeError',
          late: 'VersionError',
          kept: '1か2か3か',
          added: '1か2か3か1か2か3か',
          look: 'NotAllowedError',
          left: 0,
        },
        refused: {
          readSecret: 'NotAllowedError',
          infoOfSecret: 'NotAllowedError',
          infoOfNone: 'NotAllowedError',
          showSecret: 'NotAllowedError',
          trashLook: 'NotAllowedError',
          listAbove: 'NotAllowedError',
          writeLook: 'NotAllowedError',
          deleteLook: 'NotAllowedError',
          moveOut: 'NotAllowedError',
          wayUp: 'TypeError',
          writeApp: 'NotAllowedError',
          withoutWord: 403,
        },
        asHandles: {
          path: true,
          text: 'by handle',
          look: 'look',
          writeLook: 'NotAllowedError',
          makeInLook: 'NotAllowedError',
        },
        changes: { made: true, deep: true, gone: true, others: [] },
        speed: {
          // With what the watching has left there
          listed: FOLDERS * (FILES + 1) + 1,
          read: 5000,
          streamed: 200 * 1024 * 1024,
        },
        data: 'nothing',
        chosen: ['chosen.txt'],
      });
      const { times } = said;
      Object.entries(LIMITS).forEach(([name, limit]) => {
        const took: unknown = Object.entries(times ?? {}).find(([one]) => one === name)?.[1];
        if (typeof took !== 'number' || took > limit) problems.push({ name, took, limit });
      });
    } catch (error) {
      await picture('disk');
      throw error;
    }
    first.kill();
    await first.exited;
    const again = at('again.txt');
    made.open(again);
    expect(await found(again, isEnd), {
      refused: 'nothing',
      text: 'chosen',
      left: 0,
      forgotten: 'NotAllowedError',
    });
  }
  {
    await using made = await make();
    const closed = at('closed.txt');
    made.open(closed);
    // Its page does not even have the functions
    expect(await found(closed, isEnd), {
      refused: 'NotSupportedError',
      choose: 'NotSupportedError',
    });
  }
} finally {
  await rm(place, { recursive: true, force: true });
}
if (problems.length === 0)
  console.error('okeru-webview: the page has the files that it was given, and no others');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
