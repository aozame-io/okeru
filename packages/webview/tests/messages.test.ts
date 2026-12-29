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
const said = (body: unknown): unknown => {
  if (body instanceof Uint8Array || body instanceof ArrayBuffer)
    return new TextDecoder().decode(body);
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
/** The window for `appFetch()`: each answer is empty. */
const fetched = (name: string): Response => {
  if (name === 'fetch') return Response.json(3);
  return name.startsWith('fetchhead') ? Response.json(messages.fetchHead) : new Response('');
};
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
    location: new URL('okeru://app/'),
    ALLOWED: ['tray'],
    document: { title: '' },
  });
  globalThis.fetch = Object.assign(
    (path: string, { body }: { body: BodyInit }) => {
      const name = path.replace('/~okeru/', '');
      asked.push({ name, body: said(body) });
      if (name.startsWith('fetch')) return Promise.resolve(fetched(name));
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

test('the page fetches as it is written', async () => {
  const { appFetch } = await import('../src/page/fetch');
  const stream = new Response('a piece').body;
  const questions = await asks(async () => {
    const answer = await appFetch('https://example.com/a?b=c#d');
    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe('');
    await appFetch('http://127.0.0.1:1234/', { method: 'post', body: 'milk\nbread' });
    await appFetch('https://a.example/', { method: 'PUT', body: stream });
  });
  wanted('fetchhead', 'fetchmore', 'fetchsend', 'fetchsent', 'fetchstop').forEach((question) => {
    expect(questions).toContainEqual(question);
  });
  const lines = questions.filter(({ name }) => name === 'fetch').map(({ body }) => body);
  const load = String(performance.timeOrigin);
  const [simple, small, , pieces] = messages.fetch.map((line) => ({
    ...line,
    load,
    headers: expect.anything() as unknown,
  }));
  expect(lines[0]).toEqual(simple);
  // The body stands behind the line
  const [line = '', ...body] = String(lines[1]).split('\n');
  expect(JSON.parse(line)).toEqual(small);
  expect(body).toEqual(['milk', 'bread']);
  expect(lines[2]).toEqual(pieces);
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
  // It has lines of its own
  written.push('fetch');
  expect([...new Set(names)].toSorted()).toEqual([...new Set(written)].toSorted());
});

test('the window is told of the app as it is written', () => {
  const about: unknown = aboutOf(messages.about);
  expect(about).toEqual(messages.about);
  expect(messages.about.allow).toEqual([...ALLOWABLE]);
});
