import { afterAll, beforeAll, expect, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { makeDmg } from '../src/installer/dmg';

const { PATH = '' } = process.env;
let folder = '';
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'okeru-dmg-test-'));
  process.env['PATH'] = `${folder}:${PATH}`;
});
afterAll(async () => {
  process.env['PATH'] = PATH;
  await rm(folder, { recursive: true });
});

async function program(name: string, text: string): Promise<void> {
  const path = join(folder, name);
  await Bun.write(path, `#!${process.execPath}\n${text}`);
  await chmod(path, 0o755);
}

test.skipIf(process.platform === 'win32')(
  'a disk that Finder has put away already, and that is only in the list, stops nothing',
  async () => {
    // No Mac here. This is what hdiutil said on one, where it happens now and then
    await Promise.all([
      program('ditto', ''),
      program('osascript', ''),
      // The one of the system waits for every disk of the computer
      program('sync', ''),
      program(
        'hdiutil',
        String.raw`import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [what, ...args] = process.argv.slice(2);
appendFileSync(join(import.meta.dir, 'heard'), what + '\n');
const draft = join(import.meta.dir, 'draft');
if (what === 'create') writeFileSync(draft, args.at(-1));
if (what === 'attach') console.log('/dev/disk9 \t GUID\n/dev/disk9s1 \t Apple_HFS \t /Volumes/Notes');
if (what === 'info') console.log('image-path : ' + (await Bun.file(draft).text()));
if (what === 'detach') {
  console.error('hdiutil: detach failed - No such file or directory');
  process.exitCode = 1;
}`,
      ),
    ]);
    const about = { name: 'Notes', program: 'notes', version: '1.2.3' };
    await mkdir(join(folder, 'Notes.app'));
    const path = await makeDmg({ about, outdir: folder } as never, join(folder, 'Notes.app'));
    expect(path).toBe(join(folder, 'notes-1.2.3.dmg'));
    const heard = await Bun.file(join(folder, 'heard')).text();
    expect(heard.trim().split('\n')).toEqual(['create', 'attach', 'info', 'detach', 'convert']);
  },
);
