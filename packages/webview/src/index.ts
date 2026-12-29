/**
 * Puts a built web app and the window for it into one folder that runs on a computer like this one: `<name>` (the window), `page/`
 * (the app as it is), `page.js` (what the window adds to it) and `okeru.json` (what the window has to know). On a Mac they lie in
 * `<name>.app`. All that is to be said of the app is in its manifest already.
 *
 * It runs on Node too, so there is no `Bun.*` here.
 */
import { chmod, copyFile, cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';

import { colourOf } from '../../pwa/src/icons';
import { helperOf, ICON, MARK } from './about';
import { dressed } from './exe';
import { helperFor } from './helper';
import { icnsOf, plistFor } from './macApp';
import { aboutOf } from './model/about';
import { exists, manifestIn } from './model/manifest';
import { packSettings, tell } from './model/options';
import type { PackOptions } from './options';
import { smallerOnes } from './pictures';
import { run } from './run';
import { thin } from './thin';

export { makeInstaller } from './installer/index';
export type { InstallerOptions, PackOptions } from './options';

/** What this package has beside its code: `page.js`, `NOTICES.txt` and `bin/`. */
const OWN = import.meta.dirname;
const ENDING = process.platform === 'win32' ? '.exe' : '';

/** The window for this computer. One for a Mac runs on both kinds, and a Windows on ARM runs the one for x64. */
async function windowProgram(): Promise<string> {
  const { platform, arch } = process;
  const name =
    { darwin: 'darwin', win32: 'win32-x64' }[platform as string] ?? `${platform}-${arch}`;
  const path = join(OWN, 'bin', name, `okeru-webview${ENDING}`);
  if (!(await exists(path))) throw new Error(`there is no window for ${name}`);
  return path;
}

/** Removes what was made here before, and nothing else. `marked`: the folder in it that has the mark. */
async function clear(folder: string, marked: string): Promise<void> {
  if (!(await exists(folder))) return;
  const names = await readdir(folder);
  if (names.length > 0 && !(await exists(join(marked, MARK))))
    throw new Error(`${folder} has other things in it. Choose a new folder`);
  await rm(folder, { recursive: true });
}

const isIn = (path: string, folder: string): boolean => {
  const way = relative(resolve(folder), resolve(path));
  return way === '' || !/^(?:\.\.(?:[/\\]|$)|[A-Za-z]:|[/\\])/u.test(way);
};

const programNameOf = (name: string): string =>
  name
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, '-')
    .replaceAll(/^-|-$/gu, '') || 'app';

/** The sizes of the icon in a program for Windows, and in an app of a Mac. */
const WINDOWS_ICONS = [16, 20, 24, 32, 40, 48, 64, 256];
/** Of a window itself. A larger one only makes the window open later. */
const WINDOW_ICON = 128;
const MAC_ICONS = [32, 64, 128, 256, 512, 1024];

/** Gives the path of what is to be opened: the program, or on a Mac the app with it. */
export async function pack(options: PackOptions): Promise<string> {
  const { page, outdir, id, version, allow, mac, helper: path } = packSettings(options);
  if (isIn(outdir, page) || isIn(page, outdir))
    throw new Error('the web app and what is made of it cannot lie in one another');
  if (path !== undefined && isIn(path, outdir))
    throw new Error(`the helper lies in ${outdir}, which is written anew. Build it elsewhere`);
  const [host, said, helper] = await Promise.all([
    windowProgram(),
    manifestIn(page),
    path === undefined ? undefined : helperFor(path, mac),
  ]);
  said.notes.forEach((note) => tell(note));
  const { name, short, icon, kinds } = said;
  const about = aboutOf({
    id,
    name,
    program: programNameOf(short),
    version,
    icon,
    background: colourOf(said.background),
    kinds,
    allow: Object.keys(allow),
    mac: process.platform === 'darwin' ? mac : undefined,
    helper: helper === undefined ? undefined : true,
  });
  const { program } = about;
  const iconsOf = async (sizes: readonly number[]): Promise<ReadonlyMap<number, Uint8Array>> =>
    icon === undefined ? new Map() : smallerOnes(await readFile(join(page, icon)), sizes);

  const lay = async (inside: string, executable: string): Promise<void> => {
    await Promise.all([inside, dirname(executable)].map((one) => mkdir(one, { recursive: true })));
    await Promise.all([
      cp(page, join(inside, 'page'), { recursive: true }),
      copyFile(join(OWN, 'page.js'), join(inside, 'page.js')),
      copyFile(join(OWN, 'NOTICES.txt'), join(inside, 'NOTICES.txt')),
      writeFile(join(inside, MARK), JSON.stringify(about)),
      copyFile(host, executable),
    ]);
    await chmod(executable, 0o755);
    if (helper === undefined) return;
    const beside = join(dirname(executable), `${helperOf(program)}${ENDING}`);
    await writeFile(beside, helper);
    await chmod(beside, 0o755);
  };
  const layIcon = async (inside: string): Promise<void> => {
    if (icon === undefined) return;
    const file = join(page, icon);
    // One that cannot be made smaller may still be one that the window can read
    const [small] = await iconsOf([WINDOW_ICON]).then(
      (icons) => [...icons.values()],
      async () => [await readFile(file)],
    );
    if (small !== undefined) await writeFile(join(inside, ICON), small);
  };
  if (process.platform !== 'darwin') {
    await clear(outdir, outdir);
    const executable = join(outdir, `${program}${ENDING}`);
    await lay(outdir, executable);
    await layIcon(outdir);
    if (process.platform === 'win32')
      await writeFile(
        executable,
        dressed(await readFile(host), about, await iconsOf(WINDOWS_ICONS)),
      );
    return executable;
  }
  // A slash or a colon would be a folder
  const app = join(outdir, `${short.replaceAll(/[/:]/gu, '-')}.app`);
  const contents = join(app, 'Contents');
  const inside = join(contents, 'Resources');
  await clear(app, inside);
  await lay(inside, join(contents, 'MacOS', program));
  if (mac !== undefined)
    await writeFile(join(contents, 'MacOS', program), thin(await readFile(host), mac));
  // Its windows have none, but the tray has
  if (allow.tray !== undefined) await layIcon(inside);
  await Promise.all([
    writeFile(join(contents, 'Info.plist'), plistFor(about, { short, allow })),
    writeFile(join(inside, 'icon.icns'), icnsOf(await iconsOf(MAC_ICONS))),
  ]);
  // Signed by nobody: enough for the Mac that made it, and what others need before they open it at all
  if (helper !== undefined) {
    // What lies in an app is signed before it. It may need what it was allowed, such as to write programs into its memory
    const beside = join(contents, 'MacOS', helperOf(program));
    await run('codesign', '--force', '--preserve-metadata=entitlements', '--sign', '-', beside);
  }
  await run('codesign', '--force', '--sign', '-', app);
  return app;
}
/** The program in what `pack` made. */
export const programIn = (packed: string): string =>
  packed.endsWith('.app')
    ? join(packed, 'Contents/MacOS', programNameOf(basename(packed, '.app')))
    : packed;
