/** What a page asks about files and folders by where they are: the side of the page, as `messages.test.ts`. */
import { afterAll, beforeAll, expect, test } from 'bun:test';

import type { FileNumber } from '../src/page/given';
import { asks, beginAsking, endAsking, wanted } from './asking';
import messages from './messages.json';

beforeAll(beginAsking);
afterAll(endAsking);

test('the page asks for files by where they are as it is written', async () => {
  const { disk } = await import('../src/page/disk');
  const { GivenFile } = await import('../src/page/files');
  const { number, name } = messages.given;
  const file: unknown = new GivenFile({ number: number as FileNumber, name });
  // What the window answers is of no use here, and only what is asked is looked at
  const tasks: (() => unknown)[] = [
    () => disk.pathOf(file as FileSystemHandle, { remember: true }),
    () => disk.remembered(),
    () => disk.forget('/a'),
    () => disk.placeOf('documents'),
    () => disk.listFolder('/a', { deep: true, skip: ['.git'] }),
    () => disk.infoOf('/a'),
    () => disk.readFile('/a'),
    () => disk.readFile('/a', { from: 2, length: 3 }),
    () => disk.readFiles(['/a', '/b']),
    () => disk.makeFolder('/a'),
    () => disk.move('/a', '/b'),
    () => disk.copy('/a', '/b', { replace: true }),
    () => disk.moveToTrash('/a'),
    () => disk.deleteForever('/a'),
    () => disk.showInFolder('/a'),
    () => disk.openFolder('/a'),
    () => disk.watchFolder('/a', () => undefined, { skip: ['.git'] }),
    // Of a page that was there before
    () => okeruDisk(7, {}),
    () => disk.writeFile('/あ', 'any bytes', { unlessChangedSince: 5 }),
    () => disk.writeFile('/a', new Response('bits').body ?? '', { unlessChangedSince: 5 }),
    () => disk.writeFile('/a', new Response('bits').body ?? '', { append: true }),
  ];
  const { okeruDisk } = await import('../src/page/disk');
  const questions = await asks(async () => {
    await tasks.reduce<Promise<unknown>>(async (before, task) => {
      await before;
      return Promise.resolve(task()).catch(() => undefined);
    }, Promise.resolve());
  });
  expect(questions).toEqual(wanted('disk', 'diskwrite', 'diskdraft'));
});

test('what the window tells of a folder is read', async () => {
  const { aboutIn, changesOf, piecesIn, rowsIn } = await import('../src/page/givenDisk');
  const row = ['a/b.txt', 'file', 3, 5, false, false];
  expect(await rowsIn(Response.json([row, ['c', 'folder', 0, 5, false, true]]))).toEqual([
    { way: 'a/b.txt', kind: 'file', size: 3, modified: 5, isLink: false },
    { way: 'c', kind: 'folder', size: 0, modified: 5, isLink: false, isUnread: true },
  ]);
  const about = { kind: 'file', size: 3, modified: 5, isLink: true };
  expect(await aboutIn(Response.json(about))).toEqual(about as Awaited<ReturnType<typeof aboutIn>>);
  const pieces = await piecesIn(new Response('[2,null,0,3]\nab\ncd'.replace('ab\n', 'ab')));
  expect(pieces.map((piece) => piece && new TextDecoder().decode(piece))).toEqual([
    'ab',
    undefined,
    '',
    'cd',
  ]);
  expect(changesOf({ changes: [['a', 'gone']], isLost: false })).toEqual({
    changes: [{ way: 'a', kind: 'gone' }],
    isLost: false,
  });
  expect(() => changesOf({ changes: [['a', 'eaten']] })).toThrow(TypeError);
});
