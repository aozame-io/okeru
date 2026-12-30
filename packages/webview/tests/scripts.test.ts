/** The scripts that open an app from a terminal. The one of Linux runs here with a program that only writes down what it is given. */
import { expect, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { parse } from 'valibot';

import { scriptsOf } from '../src/command';
import { CommandName } from '../src/model/names';

const name = parse(CommandName, 'notes');

test('each system has its own, and Windows has one for the terminal of Git too', () => {
  const windows = scriptsOf(name, 'win32');
  expect(Object.keys(windows)).toEqual(['notes.cmd', 'notes']);
  // cmd.exe needs both letters at the end of a line
  expect(windows['notes.cmd']).toBe('@start "" "%~dp0..\\notes.exe" %*\r\n');
  expect(windows['notes']).not.toContain('\r');
  expect(Object.keys(scriptsOf(name, 'darwin'))).toEqual(['notes']);
  expect(Object.keys(scriptsOf(name, 'linux'))).toEqual(['notes']);
});

/** Opens the script by a link, as it lies in the PATH, and gives what the program was given. */
async function givenBy(platform: 'darwin' | 'linux', folder: string): Promise<string> {
  const isMac = platform === 'darwin';
  const own = join(folder, isMac ? 'My Notes.app' : 'My Notes');
  const script = join(own, isMac ? 'Contents/Resources/bin/notes' : 'bin/notes');
  const [said, bin] = [join(folder, 'said'), join(folder, 'path')];
  // On a Mac, `open` is told which app it is
  const program = isMac ? join(bin, 'open') : join(own, 'notes');
  await mkdir(bin, { recursive: true });
  await Promise.all([
    Bun.write(script, scriptsOf(name, platform)['notes'] ?? ''),
    Bun.write(
      program,
      `#!/bin/sh\nprintf '%s|' "$@" > "${said}.new"\nmv "${said}.new" "${said}"\n`,
    ),
    symlink(script, join(bin, 'notes')),
  ]);
  await Promise.all([script, program].map((path) => chmod(path, 0o755)));
  const env = { ...process.env, PATH: `${bin}:${process.env['PATH'] ?? ''}` };
  const { exitCode, stdout, stderr } = await Bun.$`notes ${['a b.txt', '$HOME', '"*"']}`
    .env(env)
    .quiet()
    .nothrow();
  expect([exitCode, stdout.toString(), stderr.toString()]).toEqual([0, '', '']);
  // It gives the terminal back before the program is done
  const look = async (): Promise<string> => {
    if (await Bun.file(said).exists()) return Bun.file(said).text();
    await Bun.sleep(10);
    return look();
  };
  return look();
}

test.skipIf(process.platform === 'win32')(
  'a Mac opens the app that the script lies in',
  async () => {
    const folder = await mkdtemp(join(tmpdir(), 'okeru scripts '));
    const own = join(folder, 'My Notes.app');
    expect(await givenBy('darwin', folder)).toBe(`-a|${own}|a b.txt|$HOME|"*"|`);
    await rm(folder, { recursive: true });
  },
);

// Only Linux has setsid
test.skipIf(process.platform !== 'linux')(
  'Linux gives the program all that was written',
  async () => {
    const folder = await mkdtemp(join(tmpdir(), 'okeru scripts '));
    expect(await givenBy('linux', folder)).toBe('a b.txt|$HOME|"*"|');
    await rm(folder, { recursive: true });
  },
);
