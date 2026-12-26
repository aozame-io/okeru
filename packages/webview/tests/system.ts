/**
 * Uses what the system has from the page of an app that says so, and then from one that does not: `mise run test:system`.
 * Folders, the clipboard, notifications, the camera and the place. What a system cannot do without a person or a device is said.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { goThrough, hands, picture, type Step } from './hands';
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

/** A Linux without a desktop has nobody to show notifications. */
async function desktop(): Promise<{
  address: string;
  shown: () => Promise<string>;
  end: () => void;
}> {
  const bus = Bun.spawn(['dbus-daemon', '--session', '--nofork', '--print-address'], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const { value } = await bus.stdout.getReader().read();
  const address = new TextDecoder().decode(value).trim();
  const python = process.env['PYTHON'] ?? '/usr/bin/python3';
  const notices = Bun.spawn([python, join(import.meta.dir, 'notices.py')], {
    env: { ...process.env, DBUS_SESSION_BUS_ADDRESS: address },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  return {
    address,
    end() {
      notices.kill();
      bus.kill();
    },
    async shown() {
      notices.kill();
      return new Response(notices.stdout).text();
    },
  };
}
const linux = platform === 'linux' ? await desktop() : undefined;
/** Where the app finds the desktop. */
const way = linux === undefined ? {} : { DBUS_SESSION_BUS_ADDRESS: linux.address };

type Said = Record<string, unknown> & { next: 'end' };
const isEnd = (what: object): what is Said => 'next' in what && what.next === 'end';
const problems: unknown[] = [];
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
      async () => {
        await hands.press('a');
        await Bun.sleep(3000);
        await hands.chooseFolder(folder);
      },
    ],
  ];
  try {
    await goThrough(file, steps);
    const said = await found(file, isEnd);
    console.error(Bun.inspect(said, { depth: 9 }));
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
    // It looked for one, and that is all that a computer without a camera can show
    if (platform === 'win32')
      expect(said, { camera: 'NotFoundError', permission: 'granted', shown: 'show' });
    if (linux !== undefined) {
      expect(said, { location: 'unknown', permission: 'granted', shown: 'show', clicked: 'click' });
      const shown = await linux.shown();
      if (shown.trim() !== JSON.stringify(['Sample', 'お知らせ', '本文'])) problems.push({ shown });
    }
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
  expect(said, { copied: 'NotAllowedError' });
  if (platform !== 'darwin') expect(said, { location: 'refused', permission: 'denied' });
  if (platform === 'win32') expect(said, { camera: 'NotAllowedError' });
}
linux?.end();
if (problems.length === 0)
  console.error('okeru-webview: the page has what it was allowed to have, and nothing else');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
