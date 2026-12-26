/** A disk for a Mac, with the app and the folder that it is dragged to. */
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

import { run } from '../run';
import type { Installer } from './deb';

/** The system looks into a disk that is being made, and then it is busy for a moment. */
async function again(left: number, task: () => Promise<void>): Promise<void> {
  try {
    await task();
  } catch (error) {
    if (left === 0) throw error;
    await pause(2000);
    await again(left - 1, task);
  }
}

/** `app` is the one with `.app` at the end. It is copied as it is, with what signed it. */
export async function makeDmg({ about, outdir }: Installer, app: string): Promise<string> {
  const { name, program, version } = about;
  const folder = await mkdtemp(join(tmpdir(), 'okeru-dmg-'));
  try {
    const disk = join(folder, 'disk');
    await mkdir(disk);
    await run('ditto', app, join(disk, basename(app)));
    await symlink('/Applications', join(disk, 'Applications'));
    const path = join(outdir, `${program}-${version}.dmg`);
    const volume = name.replaceAll(/[/:]/gu, '-');
    await again(4, () =>
      run(
        'hdiutil',
        'create',
        '-volname',
        volume,
        '-srcfolder',
        disk,
        '-format',
        'UDZO',
        '-ov',
        path,
      ),
    );
    return path;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
