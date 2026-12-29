/**
 * What the page and the window say to each other is written twice: here in TypeScript, and in `host/src/` in Rust. `messages.json` has
 * all of it. This looks at the side of the page, and `host/src/messages.rs` at the side of the window.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { join } from 'node:path';

import { ALLOWABLE } from '../src/about';
import { aboutOf } from '../src/model/about';
import type { FileNumber, Given } from '../src/page/given';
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
const wanted = (...names: string[]): Asked[] =>
  messages.asked
    .filter(({ name }) => names.includes(name.replace(/\/\d+$/u, '')))
    .map(({ name, body }) => ({ name, body }));
/** That of `openWindow()`, and not of `open()`. */
const isSending = (body: unknown): boolean =>
  typeof body === 'object' && body !== null && 'files' in body;
/** What the page asks while it does this. */
async function asks(task: () => Promise<unknown>): Promise<Asked[]> {
  asked.length = 0;
  await task();
  return [...asked];
}

beforeAll(() => {
  Object.assign(globalThis, {
    PASS: 'word',
    WINDOW: 'WindowId(1)',
    SYSTEM: 'linux',
    ALLOWED: ['tray'],
    document: { title: '', fullscreenElement: null, baseURI: 'app://localhost/index.html' },
    location: { protocol: 'app:', host: 'localhost' },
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
      await okeru.setAlwaysOnTop(true);
    }),
  ).toEqual(wanted('menu', 'tray', 'shortcuts', 'login', 'show', 'hide', 'top'));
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
  ).toEqual(wanted('state', 'open', 'resize', 'move').filter(({ body }) => !isSending(body)));
});

test('the page asks for other windows as it is written', async () => {
  const { GivenFile } = await import('../src/page/files');
  const { windows } = await import('../src/page/windows');
  const file = new GivenFile(messages.given as Given);
  const place = { left: 500, top: 300.5, width: 400, height: 300 };
  const answers: Record<string, unknown> = {
    open: messages.listed.id,
    windows: [messages.listed],
    dropped: [5, 6],
  };
  const arrivals = [messages.arrived, messages.arrived, null];
  const { fetch: before, reportError: report } = globalThis;
  globalThis.fetch = Object.assign(
    async (path: string | URL | Request, asking?: RequestInit) => {
      const answer = await before(path, asking);
      const name = (typeof path === 'string' ? path : '').replace('/~okeru/', '');
      if (name === 'take') return Response.json(arrivals.shift());
      return name in answers ? Response.json(answers[name]) : answer;
    },
    { preconnect: realFetch.preconnect },
  );
  globalThis.reportError = () => undefined;
  try {
    const got: unknown[] = [];
    const drag = { dataTransfer: { dropEffect: 'none' } } as DragEvent;
    const questions = await asks(async () => {
      await windows.openWindow('tab.html', { ...place, data: { text: 'メモ', file } });
      await windows.openWindow('/');
      expect(await windows.appWindows()).toEqual([messages.listed]);
      await windows.sendToWindow(messages.listed.id, undefined);
      expect(await windows.droppedAt(drag)).toEqual({ left: 5, top: 6 });
      const { promise, resolve } = Promise.withResolvers<undefined>();
      windows.onSent((data) => {
        got.push(data);
        if (got.length < 2) return;
        setTimeout(resolve, 10, undefined);
        throw new Error('no room');
      });
      await promise;
    });
    expect(got).toEqual([file, file]);
    const known = wanted('open', 'windows', 'send', 'dropped', 'take', 'took').filter(
      ({ name, body }) => name !== 'open' || isSending(body),
    );
    known.forEach((question) => expect(questions).toContainEqual(question));
    questions.forEach((question) => expect(known).toContainEqual(question));
  } finally {
    globalThis.fetch = before;
    globalThis.reportError = report;
  }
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
