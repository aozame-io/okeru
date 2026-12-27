/**
 * Puts a built web app and the window for it into one folder that runs on a computer like this one: `<name>` (the window), `page/`
 * (the app as it is), `page.js` (what the window adds to it) and `okeru.json` (what the window has to know). On a Mac they lie in
 * `<name>.app`. All that is to be said of the app is in its manifest already.
 *
 * It runs on Node too, so there is no `Bun.*` here.
 */
import {
  chmod,
  copyFile,
  cp,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';

import { colourOf } from '../../pwa/src/icons';
import { ALLOWABLE, ICON, MARK, type About, type Allowable, type Kind } from './about';
import { dressed } from './exe';
import { icnsOf, plistFor, type Allow, type Manifest } from './macApp';
import { smallerOnes } from './pictures';
import { run } from './run';
import { CPUS, isCpu, thin, type Cpu } from './thin';

export { makeInstaller, type InstallerOptions } from './installer/index';

export type PackOptions = {
  /** The folder with the built web app: `index.html` and `manifest.webmanifest` (or `manifest.json`) lie in it. */
  page: string;
  /** Written anew each time. A folder with other things in it is left alone, and is an error. */
  outdir: string;
  /** What the app is called among all apps, such as `io.example.app`. Keep it: what the app stores is found by it. */
  id: string;
  /** Such as `1.2.3`. The systems show it. */
  version?: string;
  /**
   * What the app uses, such as `{ camera: 'To show you to the others' }`: `camera`, `clipboard`, `location`, `login`,
   * `microphone`, `notifications`, `screen`, `shortcuts` and `tray`. Macs show the text when they ask for the camera or the microphone. The page gets nothing else.
   */
  allow?: Allow;
  /** `arm64` (Apple silicon) or `x64` (Intel): the app runs only on such Macs, and is smaller. Without it, it runs on both. */
  mac?: Cpu;
};

/** What this package has beside its code: `page.js`, `NOTICES.txt` and `bin/`. */
const OWN = import.meta.dirname;
const ENDING = process.platform === 'win32' ? '.exe' : '';

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** The window for this computer. One for a Mac runs on both kinds, and a Windows on ARM runs the one for x64. */
async function windowProgram(): Promise<string> {
  const { platform, arch } = process;
  const name =
    { darwin: 'darwin', win32: 'win32-x64' }[platform as string] ?? `${platform}-${arch}`;
  const path = join(OWN, 'bin', name, `okeru-webview${ENDING}`);
  if (!(await exists(path))) throw new Error(`there is no window for ${name}`);
  return path;
}

async function manifestOf(page: string): Promise<Manifest> {
  if (!(await exists(join(page, 'index.html')))) throw new Error(`${page} has no index.html`);
  const names = ['manifest.webmanifest', 'manifest.json'];
  const found = await Promise.all(names.map((name) => exists(join(page, name))));
  const name = names.find((_, at) => found[at] === true);
  if (name === undefined) throw new Error(`${page} has no manifest.webmanifest`);
  const manifest: unknown = JSON.parse(await readFile(join(page, name), 'utf8'));
  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    !('name' in manifest) ||
    typeof manifest.name !== 'string' ||
    manifest.name === ''
  )
    throw new Error(`${name} has no name`);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 名前のほかは、ブラウザと同じく書いてあるとおりに信じる
  return manifest as Manifest;
}

type Picture = { readonly path: string; readonly sizes: readonly string[] };
/** The PNG pictures of the app. One that the system cuts to a form has too much room around it. */
async function picturesOf(page: string, { icons = [] }: Manifest): Promise<Picture[]> {
  const whole = icons.filter(({ purpose = 'any' }) => purpose.split(' ').includes('any'));
  const pictures = whole.map(({ src, sizes = '' }) => ({
    path: decodeURIComponent(src).replace(/^(?:\.?\/)+/u, ''),
    sizes: sizes.split(' '),
  }));
  const ours = await Promise.all(
    pictures.map(async ({ path }) => path.endsWith('.png') && (await exists(join(page, path)))),
  );
  return pictures.filter((_, at) => ours[at] === true);
}
const widthOf = ({ sizes }: Picture): number =>
  Math.max(0, ...sizes.map((size) => Number.parseInt(size, 10) || 0));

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

const kindsOf = ({ file_handlers: handlers = [] }: Manifest): Kind[] =>
  handlers
    .flatMap(({ accept = {} }) => Object.entries(accept))
    .map(([type, endings]) => ({
      type,
      endings: [endings].flat().map((ending) => ending.replace(/^\./u, '')),
    }));

const isAllowable = (name: string): name is Allowable => ALLOWABLE.some((one) => one === name);

/** Gives the path of what is to be opened: the program, or on a Mac the app with it. */
export async function pack({
  page,
  outdir,
  id,
  version = '0.0.0',
  allow = {},
  mac,
}: PackOptions): Promise<string> {
  if (!/^[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)+$/u.test(id))
    throw new Error(`the id is to be like io.example.app, and not ${id}`);
  const unknown = Object.keys(allow).filter((name) => !isAllowable(name));
  if (unknown.length > 0)
    throw new Error(
      `what can be allowed is ${ALLOWABLE.join(', ')}, and not ${unknown.join(', ')}`,
    );
  // It also comes from code that has no types
  if (mac !== undefined && !isCpu(mac))
    throw new Error(`the kind of Mac is ${CPUS.join(' or ')}, and not ${String(mac)}`);
  if (isIn(outdir, page) || isIn(page, outdir))
    throw new Error('the web app and what is made of it cannot lie in one another');
  const [host, manifest] = await Promise.all([windowProgram(), manifestOf(page)]);
  const pictures = await picturesOf(page, manifest);
  const name = manifest.short_name ?? manifest.name;
  const program = programNameOf(name);
  const [largest] = pictures.toSorted((one, other) => widthOf(other) - widthOf(one));
  const about: About = {
    id,
    name: manifest.name,
    program,
    version,
    icon: largest?.path,
    background: colourOf(manifest.background_color),
    kinds: kindsOf(manifest),
    allow: Object.keys(allow).filter(isAllowable),
    mac: process.platform === 'darwin' ? mac : undefined,
  };
  const iconsOf = async (sizes: readonly number[]): Promise<ReadonlyMap<number, Uint8Array>> =>
    largest === undefined
      ? new Map()
      : smallerOnes(await readFile(join(page, largest.path)), sizes);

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
  };
  const layIcon = async (inside: string): Promise<void> => {
    if (largest === undefined) return;
    const file = join(page, largest.path);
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
  const app = join(outdir, `${name.replaceAll(/[/:]/gu, '-')}.app`);
  const contents = join(app, 'Contents');
  const inside = join(contents, 'Resources');
  await clear(app, inside);
  await lay(inside, join(contents, 'MacOS', program));
  if (mac !== undefined)
    await writeFile(join(contents, 'MacOS', program), thin(await readFile(host), mac));
  // Its windows have none, but the tray has
  if (allow.tray !== undefined) await layIcon(inside);
  await Promise.all([
    writeFile(join(contents, 'Info.plist'), plistFor(manifest, { id, version, program, allow })),
    writeFile(join(inside, 'icon.icns'), icnsOf(await iconsOf(MAC_ICONS))),
  ]);
  // Signed by nobody: enough for the Mac that made it, and what others need before they open it at all
  await run('codesign', '--force', '--sign', '-', app);
  return app;
}
/** The program in what `pack` made. */
export const programIn = (packed: string): string =>
  packed.endsWith('.app')
    ? join(packed, 'Contents/MacOS', programNameOf(basename(packed, '.app')))
    : packed;
