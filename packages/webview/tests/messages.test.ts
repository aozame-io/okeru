/**
 * What the page and the window say to each other is written twice: here in TypeScript, and in `host/src/` in Rust. `messages.json` has
 * all of it. This looks at the side of the page, and `host/src/messages.rs` at the side of the window.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { join } from 'node:path';

import { ALLOWABLE } from '../src/about';
import { aboutOf } from '../src/model/about';
import type { FileNumber } from '../src/page/given';
import type { MenuLine } from '../src/page/system';
import messages from './messages.json';

type Asked = { name: string; body: unknown };
const asked: Asked[] = [];
const { fetch: realFetch } = globalThis;

/** What the body says. That of a file or a text for the clipboard is no JSON. */
const said = (sent: unknown): unknown => {
  const body = sent instanceof Uint8Array ? new TextDecoder().decode(sent) : sent;
  if (typeof body !== 'string' || body === '') return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
};
const wanted = (...names: string[]): Asked[] =>
  messages.asked
    .filter(({ name }) => names.includes(name.replace(/\/.+$/u, '')))
    .map(({ name, body }) => ({ name, body }));
/** What the page asks while it does this. */
async function asks(task: () => Promise<unknown>): Promise<Asked[]> {
  asked.length = 0;
  await task();
  return [...asked];
}

beforeAll(() => {
  Object.assign(globalThis, {
    PASS: 'word',
    SYSTEM: 'linux',
    ALLOWED: ['tray'],
    document: { title: '' },
  });
  globalThis.fetch = Object.assign(
    (path: string, { body }: { body: BodyInit }) => {
      const name = path.replace('/~okeru/', '');
      asked.push({ name, body: said(body) });
      const answer = ['list/2', 'shortcuts', 'way/2'].includes(name) ? [] : messages.given;
      return Promise.resolve(Response.json(name === 'choose' ? [messages.given] : answer));
    },
    { preconnect: () => undefined },
  ) as typeof fetch;
});
// The files of all tests run in one place, and others need the real one
afterAll(() => {
  globalThis.fetch = realFetch;
  Object.assign(globalThis, { ALLOWED: [] });
  Reflect.deleteProperty(globalThis, 'document');
});

test('the page asks for files and folders as it is written', async () => {
  const { choose } = await import('../src/page/files');
  const { GivenFolder, showDirectoryPicker } = await import('../src/page/folder');
  const folder = new GivenFolder({ number: 2 as FileNumber, name: 'a' });
  const file = { kind: 'file', number: 1 } as Parameters<typeof folder.resolve>[0];
  expect(
    await asks(async () => {
      const types = [{ description: 'Text', accept: { 'text/plain': ['.txt', 'md'] } }];
      await choose(true, { suggestedName: 'a.txt', types });
      await showDirectoryPicker();
    }),
  ).toEqual(wanted('choose'));
  expect(
    await asks(async () => {
      await folder.getFileHandle('a.txt', { create: true });
      await folder.removeEntry('sub', { recursive: true });
      await folder.resolve(file);
      await Array.fromAsync(folder.values());
    }),
  ).toEqual(wanted('within', 'remove', 'way', 'list'));
});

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
  ];
  const { okeruDisk } = await import('../src/page/disk');
  const questions = await asks(async () => {
    await tasks.reduce<Promise<unknown>>(async (before, task) => {
      await before;
      return Promise.resolve(task()).catch(() => undefined);
    }, Promise.resolve());
  });
  expect(questions).toEqual(wanted('disk', 'diskwrite'));
});

test('what the window tells of a folder is read', async () => {
  const { aboutIn, changesOf, piecesIn, rowsIn } = await import('../src/page/given');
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
    null,
    '',
    'cd',
  ]);
  expect(changesOf({ changes: [['a', 'gone']], isLost: false })).toEqual({
    changes: [{ way: 'a', kind: 'gone' }],
    isLost: false,
  });
  expect(() => changesOf({ changes: [['a', 'eaten']] })).toThrow(TypeError);
});

test('the page asks for menus, the tray and keys as it is written', async () => {
  const { okeru } = await import('../src/page/system');
  // A role that is not here is an error of the types
  const roles: Record<NonNullable<MenuLine['role']>, true> = {
    close: true,
    copy: true,
    cut: true,
    fullscreen: true,
    minimize: true,
    paste: true,
    quit: true,
    redo: true,
    selectAll: true,
    separator: true,
    undo: true,
  };
  const items = Object.keys(roles).map((role) => ({ role }) as MenuLine);
  const line = { label: 'New', key: 'CmdOrCtrl+N', checked: true, disabled: false };
  expect(
    await asks(async () => {
      await okeru.setMenu([{ label: 'All', items: [...items, line] }]);
      await okeru.setTray({
        tooltip: 'Memo',
        icon: '/tray.png',
        isTemplate: true,
        staysOpen: true,
        items: [{ label: 'Open' }],
      });
      await okeru.setTray({ tooltip: '' });
      await okeru.setTray(null);
      await okeru.setShortcuts({ 'Ctrl+K': () => undefined });
      await okeru.opensAtLogin();
      await okeru.setOpensAtLogin(true);
      await okeru.showWindow();
      await okeru.hideWindow();
    }),
  ).toEqual(wanted('menu', 'tray', 'shortcuts', 'login', 'show', 'hide'));
});

test('a notification says what it is', async () => {
  const { Notice } = await import('../src/page/notification');
  const questions = await asks(async () => {
    const notice = new Notice('Mail', { body: 'One', tag: 'new mail' });
    notice.close();
    await Notice.requestPermission().catch(() => undefined);
  });
  wanted('notify', 'unnotify', 'asktonotify').forEach((question) => {
    expect(questions).toContainEqual(question);
  });
});

test('nothing is asked that is not written there', async () => {
  const src = join(import.meta.dir, '../src');
  const files = await Array.fromAsync(new Bun.Glob('page/*.ts').scan(src));
  files.push('page.ts');
  const code = await Promise.all(files.map((file) => Bun.file(join(src, file)).text()));
  const names = code.flatMap((text) =>
    Array.from(text.matchAll(/\bask(?:AndWait)?\(['`]([a-z]+)/gu), ([, name = '']) => name),
  );
  const written = messages.asked.map(({ name }) => name.replace(/\/.+$/u, ''));
  expect([...new Set(names)].toSorted()).toEqual([...new Set(written)].toSorted());
});

test('the window is told of the app as it is written', () => {
  const about: unknown = aboutOf(messages.about);
  expect(about).toEqual(messages.about);
  expect(messages.about.allow).toEqual([...ALLOWABLE]);
});
