/**
 * What the page and the window say to each other is written twice: here in TypeScript, and in `host/src/` in Rust. `messages.json` has
 * all of it. This looks at the side of the page, and `host/src/messages.rs` at the side of the window.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { join } from 'node:path';

import { ALLOWABLE } from '../src/about';
import { aboutOf } from '../src/model/about';
import { countIn, type FileNumber, type SystemInfo } from '../src/page/given';
import type { MenuLine } from '../src/page/menu';
import { asks, beginAsking, endAsking, has, wanted } from './asking';
import messages from './messages.json';

beforeAll(beginAsking);
afterAll(endAsking);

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

test('the page is given what the app was opened with', async () => {
  const { launchedIn } = await import('../src/page/given');
  const launched: unknown = await launchedIn(Response.json(messages.launched));
  expect(launched).toEqual(messages.launched);
  await expect(launchedIn(Response.json([{ files: [] }]))).rejects.toThrow('another form');
});

test('the page asks for menus, the tray and keys as it is written', async () => {
  const { okeru } = await import('../src/page/system');
  const { ask } = await import('../src/page/ask');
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
  const file = { number: 1 } as unknown as FileSystemHandle;
  expect(
    await asks(async () => {
      await okeru.whyReloaded();
      await okeru.setMenu([{ label: 'All', items: [...items, line] }]);
      const click = { preventDefault: () => undefined, clientX: 12.5, clientY: 34 };
      const copy: MenuLine = { label: 'Copy', role: 'copy' };
      await okeru.showContextMenu({ ...click, button: 2 } as MouseEvent, [copy]);
      await okeru.showContextMenu({ ...click, button: 0 } as MouseEvent, [{ label: 'Rename' }]);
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
      expect(await okeru.checkShortcut('Ctrl+K')).toBe('free');
      await okeru.setWhenClosed('quit');
      await okeru.setWhenClosed('dock');
      await okeru.setWhenClosed('tray');
      await okeru.opensAtLogin();
      await okeru.setOpensAtLogin(true);
      await okeru.pasteIntoOtherApp('any text');
      await okeru.pasteIntoOtherApp();
      await okeru.mayPaste();
      await okeru.askToPaste();
      await okeru.openSettings('camera');
      expect(await okeru.canVerifyPerson()).toBe(true);
      expect(await okeru.verifyPerson('open the diary')).toBe('verified');
      const lets = await okeru.preventSleep();
      const goesOff = await okeru.preventSleep({ screen: true });
      await goesOff();
      await lets();
      await lets();
      await okeru.getSecret('token').catch(() => undefined);
      await okeru.setSecret('token', '秘密');
      await okeru.setSecret('token', null);
      await okeru.setSecret('token', '秘密', { verify: 'open the diary' });
      expect(await okeru.systemInfo()).toEqual(messages.system as SystemInfo);
      expect(await okeru.deviceInfo()).toEqual(messages.device);
      expect(await countIn(Response.json(messages.load))).toEqual(messages.load);
      expect(await countIn(Response.json(null))).toBeUndefined();
      await ask('load', 'true');
      await ask('load', 'false');
      expect(await okeru.openApps()).toEqual(messages.apps);
      await okeru.networkDevices('_ipp._tcp', 3000);
      await okeru.usbDevices();
      await okeru.bluetoothDevices();
      await okeru.hasCommand();
      await okeru.setCommand(true);
      await okeru.callHelper('count', { to: [3, null] }, [file]);
      await okeru.callHelper('stop');
      await okeru.showWindow();
      await okeru.hideWindow();
      await okeru.setAlwaysOnTop(true);
      await okeru.newer().catch(() => undefined);
      await okeru.update();
    }),
  ).toEqual(
    wanted(
      'reloaded',
      'menu',
      'popup',
      'tray',
      'shortcuts',
      'shortcut',
      'whenclosed',
      'login',
      'paste',
      'maypaste',
      'asktopaste',
      'settings',
      'awake',
      'secret',
      'setsecret',
      'system',
      'device',
      'load',
      'apps',
      'find',
      'usb',
      'bluetooth',
      'command',
      'help',
      'newer',
      'update',
      'identity',
      'show',
      'hide',
      'top',
    ),
  );
});

test('an answer about a key that the page does not know is refused', async () => {
  const { okeru } = await import('../src/page/system');
  has.key = 'perhaps';
  await okeru.checkShortcut('Ctrl+K').then(
    () => expect.unreachable(),
    (error: unknown) => expect(error).toBeInstanceOf(TypeError),
  );
  has.key = 'free';
});

test('the page reads what the window says of the computer', async () => {
  const { okeru } = await import('../src/page/system');
  const found: unknown[] = [];
  const questions = await asks(async () => {
    found.push(await okeru.powerInfo());
    okeru.watchSleep(() => undefined)();
    found.push(await okeru.idleTime(), await okeru.screens());
  });
  expect(questions).toEqual(wanted('power', 'watchsleep', 'idle', 'screens'));
  expect(found).toEqual([messages.power, 1.5, messages.screens]);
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
