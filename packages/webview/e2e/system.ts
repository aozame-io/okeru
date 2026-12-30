/**
 * Uses what the system has from the page of an app that says so, and then from one that does not: `mise run test:window -- system`.
 * Folders, the clipboard, notifications, the camera and the place. What a system cannot do without a person or a device is said.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, hostname, networkInterfaces, release, totalmem } from 'node:os';
import { basename, join } from 'node:path';

import { createPush, type PushDevice } from '../../pwa/src/push';
import { makeKey } from '../../pwa/src/push/key';
import { copied, put } from './with/board';
import { desktop } from './with/desktop';
import { goThrough, hands, hasTitle, type IsWaiting, picture, type Step } from './with/hands';
import { found, ID, make, type Made } from './with/made';

const { platform } = process;
const ALLOWED = [
  'apps',
  'camera=To try it',
  'clipboard',
  'device',
  'identity',
  'load',
  'location',
  'microphone',
  'notifications',
];
const linux = platform === 'linux' ? await desktop('notices.py') : undefined;
/** A notification that is pressed brings the window to the front, and without a window manager the next one would not get the keys. */
await using desk =
  platform === 'linux' ? Bun.spawn(['openbox'], { stdio: ['ignore', 'ignore', 'ignore'] }) : null;
if (desk !== null) await Bun.sleep(1000);
/** Where the app finds the desktop. */
const way = linux === undefined ? {} : { DBUS_SESSION_BUS_ADDRESS: linux.address };

/** On a busy computer the window may not have the keys yet, and then nobody hears the first one. */
async function pressA(isWaiting: IsWaiting, tries = 3): Promise<void> {
  await hands.press('a');
  await Bun.sleep(3000);
  if (tries === 1 || !(await isWaiting())) return;
  console.error('okeru-webview: nobody heard the key, so it is pressed again');
  await pressA(isWaiting, tries - 1);
}

/** Which system this is, as another program says it. */
async function thisSystem(): Promise<object> {
  const say = {
    darwin: () => Bun.$`sw_vers -productVersion`.text(),
    win32: () => Promise.resolve(release()),
  }[platform as string];
  const version = await (
    say ?? (() => Bun.$`sh -c '. /etc/os-release; echo $VERSION_ID'`.text())
  )();
  return {
    os: { darwin: 'macos', win32: 'windows' }[platform as string] ?? 'linux',
    version: version.trim(),
    cpu: process.arch,
  };
}

/** This computer, as another program says it. */
async function thisDevice(): Promise<object> {
  const name = platform === 'darwin' ? await Bun.$`scutil --get ComputerName`.text() : hostname();
  const cards = Object.values(networkInterfaces()).flatMap((card) => card ?? []);
  const addresses = cards
    .filter(({ internal, address }) => !internal && !/^(?:fe80:|169\.254\.)/u.test(address))
    .map(({ address }) => address);
  return { name: name.trim(), addresses: new Set(addresses) };
}

type Said = Record<string, unknown> & { next: 'end' };
const isEnd = (what: object): what is Said => 'next' in what && what.next === 'end';
const problems: unknown[] = [];
const isTable = (what: unknown): what is Record<string, unknown> =>
  typeof what === 'object' && what !== null;
async function expectComputer({ device, load, apps }: Said, program: string): Promise<void> {
  const expected = await thisDevice();
  // In which order they come is for the system to say
  const said =
    isTable(device) && Array.isArray(device['addresses'])
      ? { ...device, addresses: new Set<unknown>(device['addresses']) }
      : device;
  if (!Bun.deepEquals(said, expected)) problems.push({ device, expected });
  const { cpu, memory, disk } = isTable(load) ? load : {};
  const isPart = (part: unknown): boolean =>
    isTable(part) && Number(part['used']) > 0 && Number(part['used']) < Number(part['total']);
  if (!(Number(cpu) >= 0 && Number(cpu) <= 1) || !isPart(memory) || !isPart(disk))
    problems.push({ load });
  if (!isTable(memory) || memory['total'] !== totalmem())
    problems.push({ memory, expected: totalmem() });
  // Its name is in the letters of the system, and on Linux that of the program
  const id = { darwin: ID, win32: basename(program) }[platform as string] ?? basename(program);
  const isOwn = (one: unknown): boolean =>
    isTable(one) && String(one['id']).toLowerCase() === id.toLowerCase() && one['isFront'] === true;
  if (!Array.isArray(apps) || !apps.some(isOwn)) problems.push({ apps, id });
}
const expectSystem = async ({ system }: Said): Promise<void> => {
  const expected = await thisSystem();
  if (typeof system !== 'object' || !Bun.deepEquals({ ...system, ...expected }, system))
    problems.push({ system, expected });
};
const expect = (said: Said, expected: Record<string, unknown>): void => {
  Object.entries(expected).forEach(([name, value]) => {
    if (!Bun.deepEquals(said[name], value))
      problems.push({ name, expected: value, said: said[name] });
  });
};

/** What Windows opens the program with when the first button of the last notification is pressed. */
async function pressNotice({ kept, open }: Made): Promise<void> {
  const file = Bun.file(join(kept, 'notices/ways.json'));
  const read = async (tries: number): Promise<string> => {
    if (await file.exists()) return file.text();
    if (tries === 0) throw new Error('the window has written nothing for a notification');
    await Bun.sleep(500);
    return read(tries - 1);
  };
  const [{ word } = { word: '' }] = JSON.parse(await read(40)) as { word: string }[];
  open('--notice', `okeru-0:${word}/0`);
}

/** The server of the app. It sends one as soon as the app has signed up. */
const devices = new Map<string, PushDevice>();
const push = createPush({
  key: await makeKey(),
  site: 'https://app.example.com',
  async save(device) {
    devices.set(device.endpoint, device);
    await push.send([device], {
      title: 'サーバーから',
      body: '届いた',
      tag: 'server',
    });
  },
  remove: (endpoint) => devices.delete(endpoint),
});
using server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch: (request) => push.answer(request),
});
const pushAt = `http://127.0.0.1:${String(server.port)}`;

{
  await using made = await make(ALLOWED, way, { push: `${pushAt}/okeru-push` }, () => [
    `--connect=${pushAt}`,
  ]);
  const file = join(made.folder, 'system.txt');
  // Windows keeps what is temporary among what the apps store, and Edge gives a page no folder in there
  const place = platform === 'win32' ? await mkdtemp(join(homedir(), 'okeru-')) : made.folder;
  const folder = join(place, 'フォルダー');
  await Promise.all([
    Bun.write(file, 'first'),
    Bun.write(join(folder, 'old.txt'), 'old'),
    Bun.write(join(folder, 'there.txt'), 'there'),
    Bun.write(join(place, 'secret.txt'), 'secret'),
    put('外から'),
  ]);
  const app = made.open(file);
  const steps: Step[] = [
    ['html', pressA],
    ['picture', pressA],
    [
      'apps',
      async () => {
        if (platform === 'linux') {
          const windows = await Bun.$`xdotool search --onlyvisible --pid ${app.pid}`.text();
          const window = windows.trim().split('\n').at(-1) ?? '';
          await Bun.$`${process.env['PYTHON'] ?? '/usr/bin/python3'} ${join(import.meta.dir, 'with/listed.py')} ${window}`;
        }
        await hands.press('a');
      },
    ],
    [
      'permission',
      async () => {
        await hands.press('a');
        const text = await copied();
        if (text !== '画面から') problems.push({ copied: text });
      },
    ],
    // Nobody is here to press it. Windows would open this link, which leads to the program
    ...((platform === 'win32' ? [['notice', () => pressNotice(made)]] : []) satisfies Step[]),
    [
      'folder',
      async (isWaiting) => {
        await hands.press('a');
        await Bun.sleep(3000);
        await hasTitle('open');
        await hands.chooseFolder(folder, isWaiting);
      },
    ],
  ];
  try {
    await goThrough(file, steps);
    const said = await found(file, isEnd);
    console.error(Bun.inspect(said, { depth: 9 }));
    await expectSystem(said);
    await expectComputer(said, made.program);
    expect(said, {
      copied: '外から',
      folder: {
        names: ['there.txt', '中'],
        text: 'there',
        way: ['中', 'new.txt'],
        outside: null,
        missing: 'NotFoundError',
        wrongKind: 'TypeMismatchError',
        out: 'TypeError',
        full: 'InvalidModificationError',
      },
    });
    if ((await Bun.file(join(folder, '中/new.txt')).text()) !== 'in the folder')
      problems.push('the folder has no new file');
    if (platform === 'win32')
      expect(said, {
        permission: 'granted',
        shown: 'show',
        notice: 'opened',
        later: ['on', 'on'],
        pushed: 'on',
      });
    if (platform === 'linux')
      expect(said, {
        location: 'unknown',
        known: 'granted',
        permission: 'granted',
        shown: 'show',
        clicked: 'click',
        notice: 'opened',
        later: ['on', 'on'],
        pushed: 'on',
        person: 'unavailable',
      });
    else if (!['could be asked', 'unavailable'].includes(String(said['person'])))
      problems.push({ person: said['person'] });
  } catch (error) {
    await picture('system');
    throw error;
  } finally {
    if (place !== made.folder) await rm(place, { recursive: true, force: true });
  }
}
{
  await using made = await make([], way);
  const file = join(made.folder, 'refused.txt');
  await Promise.all([Bun.write(file, 'first'), put('秘密')]);
  made.open(file);
  await goThrough(file, [
    ['html', pressA],
    ['picture', pressA],
    ['permission', pressA],
  ]);
  const said = await found(file, isEnd);
  console.error(Bun.inspect(said, { depth: 9 }));
  // This needs no word of the maker
  await expectSystem(said);
  const no = 'NotAllowedError';
  expect(said, {
    copied: no,
    person: no,
    device: no,
    load: no,
    apps: no,
    notice: no,
    later: no,
    pushed: no,
  });
  if (platform !== 'darwin') expect(said, { location: 'refused', permission: 'denied' });
  if (platform === 'linux') expect(said, { known: 'default' });
  // Without a camera, as here, Edge says NotFoundError before it asks whether the app may use one,
  // so that says nothing. The answer for a camera is tested in host/src/app/allowed.rs
}
if (devices.size > 0) problems.push({ devices: 'stopPush() did not reach the server' });
if (linux !== undefined) {
  // Of the first app, and none of the second
  const shown = await linux.end();
  const expected = [
    ['Sample', 'お知らせ', '本文'],
    ['Sample', '画面から', '1 &lt; 2', [['0', '開く']], true],
    ['Sample', 'あとで', ''],
    ['Sample', 'サーバーから', '届いた'],
  ];
  if (shown.trim() !== expected.map((one) => JSON.stringify(one)).join('\n'))
    problems.push({ shown, expected });
}
if (problems.length === 0)
  console.error('okeru-webview: the page has what it was allowed to have, and nothing else');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
