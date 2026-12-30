/** A disk for a Mac, with the app and the folder that it is dragged to. */
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { usualOf } from '../../../core/src/model/localized';
import { readPng } from '../../../core/src/picture/png';
import { ran } from '../../../core/src/ran';
import type { Installer } from '../model/about';
import { again, run } from '../run';

/** A disk that is gone from the desktop may still be held for a while, and until then nothing can be made of its file. */
async function letGo(device: string, draft: string): Promise<void> {
  // The folder has a name of its own. The path before it may be written in another way
  const file = join(basename(dirname(draft)), basename(draft));
  const isHeld = async (): Promise<boolean> => {
    const held = await run('hdiutil', 'info');
    return held.includes(file);
  };
  await again(15, async () => {
    if (!(await isHeld())) return;
    const { code, error } = await ran('hdiutil', ['detach', device]);
    // Finder was faster, and only the list still has it. Nothing is left to do, and `convert` waits for the list too
    if (error.includes('No such file or directory')) return;
    if (code !== 0) throw new Error(`hdiutil failed (${String(code)}):\n${error}`);
    if (await isHeld()) throw new Error(`macOS does not let go of ${draft}`);
  });
}

const quoted = (text: string): string =>
  `"${text.replaceAll('\\', String.raw`\\`).replaceAll('"', String.raw`\"`)}"`;
/** Where Finder shows what: the app on the left, the folder on the right, and the terms below. */
function layout(
  disk: string,
  app: string,
  license: string | undefined,
  [width, height]: readonly [number, number],
  hasPicture: boolean,
): string {
  const put = (name: string, across: number, down: number): string =>
    `set position of item ${quoted(name)} of container window to {${String(Math.round(width * across))}, ${String(Math.round(height * down))}}`;
  // The bar with the title is a part of the window
  const bounds = [200, 120, 200 + width, 120 + height + 28].join(', ');
  const middle = license === undefined ? 0.45 : 0.36;
  return `tell application "Finder"
  tell disk ${quoted(disk)}
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    set bounds of container window to {${bounds}}
    set shown to icon view options of container window
    set arrangement of shown to not arranged
    set icon size of shown to 112
    set text size of shown to 13
    ${hasPicture ? 'set background picture of shown to file ".background:picture.png"' : ''}
    ${put(app, 0.27, middle)}
    ${put('Applications', 0.73, middle)}
    ${license === undefined ? '' : put(license, 0.5, 0.78)}
    close
    open
    delay 1
    close
  end tell
end tell`;
}

/** `app` is the one with `.app` at the end. It is copied as it is, with what signed it. */
export async function makeDmg(
  { about, license: terms, picture, outdir }: Installer,
  app: string,
): Promise<string> {
  const { name, program, version } = about;
  // A disk is the same for everybody
  const license = terms === undefined ? undefined : usualOf(terms);
  const folder = await mkdtemp(join(tmpdir(), 'okeru-dmg-'));
  try {
    const disk = join(folder, 'disk');
    await mkdir(disk);
    await run('ditto', app, join(disk, basename(app)));
    if (license !== undefined) await copyFile(license, join(disk, basename(license)));
    await symlink('/Applications', join(disk, 'Applications'));
    if (picture !== undefined) {
      await mkdir(join(disk, '.background'));
      await copyFile(picture, join(disk, '.background/picture.png'));
    }
    const { width, height } =
      picture === undefined ? { width: 640, height: 400 } : readPng(await readFile(picture));

    // Finder writes down how it shows a disk, so there has to be one that it can write to
    const draft = join(folder, 'draft.dmg');
    const volume = name.replaceAll(/[/:]/gu, '-');
    const making = ['-volname', volume, '-srcfolder', disk, '-fs', 'HFS+', '-format', 'UDRW'];
    // The system looks into a disk that is being made, and then it is busy for a moment
    await again(4, () => run('hdiutil', 'create', ...making, '-ov', draft));
    const said = await run('hdiutil', 'attach', '-readwrite', '-noverify', '-noautoopen', draft);
    const place = /\/Volumes\/.*$/mu.exec(said)?.[0];
    const device = /^\/dev\/disk\d+/mu.exec(said)?.[0];
    if (place === undefined || device === undefined)
      throw new Error(`the disk is nowhere:\n${said}`);
    try {
      const script = layout(
        basename(place),
        basename(app),
        license === undefined ? undefined : basename(license),
        [width, height],
        picture !== undefined,
      );
      await again(2, () => run('osascript', '-e', script));
      await run('sync');
    } catch (error) {
      const why = 'Finder did not arrange the disk. Allow this to control Finder when macOS asks';
      if (picture !== undefined) throw new Error(why, { cause: error });
      // It works all the same, and only looks plain
      console.error(`okeru-webview: ${why}`);
    } finally {
      await letGo(device, draft);
    }
    const path = join(outdir, `${program}-${version}.dmg`);
    await again(15, () => run('hdiutil', 'convert', draft, '-format', 'UDZO', '-ov', '-o', path));
    return path;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
