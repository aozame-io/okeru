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

test('the page speaks with the helper as it is written', async () => {
  const { helper } = await import('../src/page/link');
  const sent = await asks(async () => {
    const control = new AbortController();
    const asking = helper?.call('wait', [1], { signal: control.signal });
    control.abort(new Error('enough'));
    await expect(asking).rejects.toThrow('enough');
  });
  const names = sent.map(({ name }) => name).filter((name) => name !== 'linkopen');
  const known = wanted('linkcall', 'linksend', 'linkmore').map(({ name }) => name);
  expect(names.toSorted()).toEqual(known.toSorted());
});

test('no call waits for ever when one does not come to the window, or its answer not to the page', async () => {
  const { helper } = await import('../src/page/link');
  const waits = helper?.call('wait', []);
  const isTold = expect(waits).rejects.toHaveProperty('name', 'NetworkError');
  await Bun.sleep(5);
  // Any other mistake is of this one call
  has.call = 404;
  await expect(helper?.call('read', [])).rejects.toHaveProperty('name', 'NotFoundError');
  expect(await Promise.race([waits, Bun.sleep(5).then(() => 'waits')])).toBe('waits');
  has.call = 425;
  await expect(helper?.call('write', [])).rejects.toHaveProperty('name', 'NetworkError');
  await isTold;
  has.call = 200;
  const control = new AbortController();
  const next = await asks(async () => {
    const asking = helper?.call('write', [], { signal: control.signal });
    await Bun.sleep(5);
    control.abort(new Error('enough'));
    await expect(asking).rejects.toThrow('enough');
  });
  expect(next[0]?.name).toBe('linkopen');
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
  const { newer, putIn } = await import('../src/page/updates');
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
      await okeru.askToPaste(false);
      await okeru.askToPaste({ color: '#d92d20', text: 'any text' });
      await okeru.openSettings('camera');
      expect(await okeru.canVerifyPerson()).toBe(true);
      expect(await okeru.verifyPerson('open the diary')).toBe('verified');
      const prevent = async (screen: boolean): Promise<() => void> => {
        const { promise, resolve } = Promise.withResolvers<unknown>();
        const stop = okeru.preventSleep({ screen, onChange: resolve });
        expect(await promise).toBe('on');
        return stop;
      };
      const lets = await prevent(false);
      const goesOff = await prevent(true);
      // Nobody is told when the window has heard that it was stopped
      goesOff();
      await Bun.sleep(1);
      lets();
      lets();
      await Bun.sleep(1);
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
      await newer().catch(() => undefined);
      await putIn();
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

test('notify() says all of it', async () => {
  const { closeNotice, notify } = await import('../src/page/notice');
  const questions = await asks(async () => {
    const mail = { title: 'Mail', body: 'One', tag: 'new mail', open: '/mail?a=b#c' };
    const buttons = [{ title: 'Later', open: '../later' }];
    expect(await notify({ ...mail, buttons, at: new Date(1_800_000_000_000) })).toBe('on');
    await closeNotice('new mail');
    // Another site would be opened with all that the app may do
    const elsewhere = notify({ title: 'a', open: 'https://example.com/' });
    await expect(elsewhere).rejects.toThrow('a page of the app');
  });
  const [notice, unnotice] = wanted('notice', 'unnotice');
  // There is nothing here that could read a picture
  expect(questions).toEqual([
    { ...notice, body: { ...(notice?.body as object), image: null } } as never,
    unnotice as never,
  ]);
});

test('the page fetches as it is written', async () => {
  const { appFetch } = await import('../src/page/fetch');
  const stream = new Response('a piece').body;
  const questions = await asks(async () => {
    const answer = await appFetch('https://example.com/a?b=c#d');
    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe('');
    // An answer that nobody reads is given up some time later, and another test would hear of that
    const small = await appFetch('http://127.0.0.1:1234/', { method: 'post', body: 'milk\nbread' });
    await small.text();
    const sent = await appFetch('https://a.example/', { method: 'PUT', body: stream });
    await sent.text();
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
  const written = messages.asked.map(({ name }) => name.replace(/\/.+$/u, ''));
  // It has lines of its own
  written.push('fetch');
  expect([...new Set(names)].toSorted()).toEqual([...new Set(written)].toSorted());
});

test('the window is told of the app as it is written', () => {
  const about: unknown = aboutOf(messages.about);
  expect(about).toEqual(messages.about);
  expect(messages.about.allow).toEqual([...ALLOWABLE]);
});
