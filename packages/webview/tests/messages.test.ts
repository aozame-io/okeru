/**
 * What the page and the window say to each other is written twice: here in TypeScript, and in `host/src/` in Rust. `messages.json` has
 * all of it. This looks at the side of the page, and `host/src/messages.rs` at the side of the window.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { join } from 'node:path';

import { ALLOWABLE } from '../src/about';
import { aboutOf } from '../src/model/about';
import { countIn, type FileNumber, type SystemInfo } from '../src/page/given';
import type { MenuLine } from '../src/page/system';
import messages from './messages.json';

type Asked = { name: string; body: unknown };
const asked: Asked[] = [];
const { fetch: realFetch } = globalThis;

/** What the body says. That of a file or a text for the clipboard is no JSON. */
const said = (body: unknown): unknown => {
  if (typeof body !== 'string' || body === '') return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
};
/** What the window says of a key. */
let keyState = 'free';
const wanted = (...names: string[]): Asked[] =>
  messages.asked
    .filter(({ name }) => names.includes(name.replace(/\/\d+$/u, '')))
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
    ALLOWED: ['power', 'tray'],
    document: { title: '', fullscreenElement: null, baseURI: 'app://localhost/index.html' },
    location: { protocol: 'app:', host: 'localhost' },
  });
  globalThis.fetch = Object.assign(
    (path: string, { body }: { body: BodyInit }) => {
      const name = path.replace('/~okeru/', '');
      asked.push({ name, body: said(body) });
      const answer = ['bluetooth', 'find', 'list/2', 'shortcuts', 'usb', 'way/2'].includes(name)
        ? []
        : messages.given;
      const { apps, device, load, power, screens, system } = messages;
      const known: Record<string, unknown> = {
        choose: [messages.given],
        identity: body === 'null' ? true : 'verified',
        shortcut: keyState,
        idle: 1.5,
        apps,
        device,
        load,
        power,
        screens,
        system,
      };
      return Promise.resolve(Response.json(known[name] ?? answer));
    },
    { preconnect: () => undefined },
  ) as typeof fetch;
});
// The files of all tests run in one place, and others need the real one
afterAll(() => {
  globalThis.fetch = realFetch;
  Object.assign(globalThis, { ALLOWED: [] });
  Reflect.deleteProperty(globalThis, 'document');
  Reflect.deleteProperty(globalThis, 'location');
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
  expect(
    await asks(async () => {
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
      await okeru.showWindow();
      await okeru.hideWindow();
      await okeru.setAlwaysOnTop(true);
    }),
  ).toEqual(
    wanted(
      'menu',
      'popup',
      'tray',
      'shortcuts',
      'shortcut',
      'whenclosed',
      'login',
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
      'identity',
      'show',
      'hide',
      'top',
    ),
  );
});

test('an answer about a key that the page does not know is refused', async () => {
  const { okeru } = await import('../src/page/system');
  keyState = 'perhaps';
  await okeru.checkShortcut('Ctrl+K').then(
    () => expect.unreachable(),
    (error: unknown) => expect(error).toBeInstanceOf(TypeError),
  );
  keyState = 'free';
});

test('the page asks for the size and the place of its window as it is written', async () => {
  const { okeru } = await import('../src/page/system');
  const { opening, sized } = await import('../src/page/bounds');
  expect(
    await asks(async () => {
      // The answer here is one of a file
      await okeru.getWindowBounds().catch(() => undefined);
      await okeru.setWindowState('maximized');
      await okeru.setWindowState('minimized');
      await okeru.setWindowState('fullscreen');
      await okeru.setWindowState('normal');
      const open = opening(() => null);
      open('notes.html', '', 'popup,Width=400,height=300, screenY=20,left=x');
      open('notes.html', '_self', 'width=400');
      open('https://example.com', '', 'width=400');
      sized.resizeTo(640, 480.5);
      sized.moveTo(-20, 40);
    }),
  ).toEqual(wanted('state', 'open', 'resize', 'move'));
});

test('the page asks for a mark on the icon as it is written', async () => {
  const { okeru } = await import('../src/page/system');
  const { badge } = await import('../src/page/badge');
  expect(
    await asks(async () => {
      await badge.setAppBadge(5);
      await badge.clearAppBadge();
      await okeru.setProgress(0.4);
    }),
  ).toEqual(wanted('badge', 'progress'));
  await expect(badge.setAppBadge(-1)).rejects.toThrow(TypeError);
  await expect(okeru.setProgress(Number.NaN)).rejects.toThrow(TypeError);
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
  const written = messages.asked.map(({ name }) => name.replace(/\/\d+$/u, ''));
  expect([...new Set(names)].toSorted()).toEqual([...new Set(written)].toSorted());
});

test('the window is told of the app as it is written', () => {
  const about: unknown = aboutOf(messages.about);
  expect(about).toEqual(messages.about);
  expect(messages.about.allow).toEqual([...ALLOWABLE]);
});
