/**
 * What the page and the window say to each other is written twice: here in TypeScript, and in `host/src/` in Rust. `messages.json` has
 * all of it. This looks at the side of the page, and `host/src/messages.rs` at the side of the window.
 */
import { afterAll, beforeAll, expect, mock, spyOn, test } from 'bun:test';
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
/** What the page asks while it does this. */
async function asks(task: () => Promise<unknown>): Promise<Asked[]> {
  asked.length = 0;
  await task();
  return [...asked];
}

beforeAll(() => {
  Object.assign(globalThis, {
    PASS: 'word',
    location: { href: 'app://localhost/deep/page' },
    SYSTEM: 'linux',
    ALLOWED: ['tray'],
    RUNS: true,
    document: { title: '' },
  });
  spyOn(crypto, 'getRandomValues').mockImplementation(<T>(into: T): T => {
    if (into instanceof Uint32Array) into.set([1, 2, 3, 4]);
    return into;
  });
  globalThis.fetch = Object.assign(
    (path: string, { body }: { body: BodyInit }) => {
      const name = path.replace('app://localhost/~okeru/', '');
      asked.push({ name, body: said(body) });
      if (name.endsWith('/7')) return Promise.resolve(new Response(name === 'end/7' ? '0' : ''));
      if (name === 'run') return Promise.resolve(Response.json(7));
      const answer = ['list/2', 'shortcuts', 'way/2'].includes(name) ? [] : messages.given;
      return Promise.resolve(Response.json(name === 'choose' ? [messages.given] : answer));
    },
    { preconnect: () => undefined },
  ) as typeof fetch;
});
// The files of all tests run in one place, and others need the real one
afterAll(() => {
  globalThis.fetch = realFetch;
  mock.restore();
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
    }),
  ).toEqual(wanted('menu', 'tray', 'shortcuts', 'login', 'show', 'hide'));
});

test('the page asks for programs as it is written', async () => {
  const { okeru } = await import('../src/page/system');
  const folder = Object.assign(Object.create(null), { number: 1 }) as FileSystemHandle;
  const questions = await asks(async () => {
    const command = await okeru.startCommand('git', ['log', folder], {
      cwd: '/tmp',
      env: { LANG: 'C' },
    });
    const writer = command.input.getWriter();
    await writer.write('any bytes');
    await writer.close();
    await Promise.all([command.output, command.errors].map((one) => new Response(one).text()));
    expect(await command.ended).toEqual({ code: 0 });
    await command.stop();
    const terminal = await okeru.openTerminal({ cwd: folder });
    await terminal.resize(100, 30);
    expect(await okeru.runInShell('ls')).toEqual({ code: 0, output: '', errors: '' });
  });
  wanted('run', 'output', 'errors', 'end', 'type', 'finish', 'resize', 'stop').forEach(
    (question) => {
      expect(questions).toContainEqual(question);
    },
  );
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
