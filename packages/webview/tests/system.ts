/**
 * Uses what the system has from the page of an app that says so, and then from one that does not: `mise run test:system`.
 * Folders, the clipboard, notifications, the camera and the place. What a system cannot do without a person or a device is said.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir, release } from 'node:os';
import { join } from 'node:path';

import { desktop } from './desktop';
import { goThrough, hands, hasTitle, picture, type Step } from './hands';
import { found, make } from './made';

const { platform } = process;
const ALLOWED = ['camera=To try it', 'clipboard', 'location', 'microphone', 'notifications'];
/** The clipboard, as another app has it. */
const board = {
  darwin: { read: ['pbpaste'], write: ['pbcopy'] },
  win32: {
    read: [
      'powershell',
      '-NoProfile',
      '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Clipboard -Raw',
    ],
    write: [
      'powershell',
      '-NoProfile',
      '-Command',
      '[Console]::InputEncoding=[Text.Encoding]::UTF8; Set-Clipboard ([Console]::In.ReadToEnd())',
    ],
  },
}[platform as string] ?? {
  read: ['xclip', '-selection', 'clipboard', '-o'],
  write: ['xclip', '-selection', 'clipboard'],
};
const env = { ...process.env, LC_ALL: 'en_US.UTF-8' };
async function put(text: string): Promise<void> {
  // What is written has to be let go of: xclip stays for as long as it is asked for it
  await Bun.spawn(board.write, { env, stdio: [new Blob([text]), 'ignore', 'ignore'] }).exited;
}
const copied = async (): Promise<string> => {
  const said = await Bun.$`${board.read}`.env(env).text();
  return said.trim();
};

const linux = platform === 'linux' ? await desktop('notices.py') : undefined;
/** Where the app finds the desktop. */
const way = linux === undefined ? {} : { DBUS_SESSION_BUS_ADDRESS: linux.address };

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

type Said = Record<string, unknown> & { next: 'end' };
const isEnd = (what: object): what is Said => 'next' in what && what.next === 'end';
const problems: unknown[] = [];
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

{
  await using made = await make(ALLOWED, way);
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
  made.open(file);
  const steps: Step[] = [
    [
      'permission',
      async () => {
        await hands.press('a');
        const text = await copied();
        if (text !== '画面から') problems.push({ copied: text });
      },
    ],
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
    if (platform === 'win32') expect(said, { permission: 'granted', shown: 'show' });
    if (platform === 'linux')
      expect(said, { location: 'unknown', permission: 'granted', shown: 'show', clicked: 'click' });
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
  await goThrough(file, [['permission', () => hands.press('a')]]);
  const said = await found(file, isEnd);
  console.error(Bun.inspect(said, { depth: 9 }));
  // This needs no word of the maker
  await expectSystem(said);
  expect(said, { copied: 'NotAllowedError' });
  if (platform !== 'darwin') expect(said, { location: 'refused', permission: 'denied' });
  // Without a camera, as here, Edge says NotFoundError before it asks whether the app may use one,
  // so that says nothing. The answer for a camera is tested in host/src/allowed.rs
}
if (linux !== undefined) {
  // Of the first app, and none of the second
  const shown = await linux.end();
  if (shown.trim() !== JSON.stringify(['Sample', 'お知らせ', '本文'])) problems.push({ shown });
}
if (problems.length === 0)
  console.error('okeru-webview: the page has what it was allowed to have, and nothing else');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
