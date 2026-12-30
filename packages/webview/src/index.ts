/**
 * Puts a built web app and the window for it into one folder that runs on a computer like this one: `<name>` (the window), `page/`
 * (the app as it is), `page.js` (what the window adds to it) and `okeru.json` (what the window has to know). On a Mac they lie in
 * `<name>.app`. All that is to be said of the app is in its manifest already.
 *
 * It runs on Node too, so there is no `Bun.*` here.
 */
import { chmod, copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { manifestIn } from '../../core/src/app/manifestIn';
import { hasPolicy } from '../../core/src/app/policy';
import { exists, MARK, clear } from '../../core/src/folder';
import { isIn } from '../../core/src/isIn';
import { Language } from '../../core/src/model/app';
import { read } from '../../core/src/model/read';
import { colourOf } from '../../core/src/picture/icons';
import { ENDING, ICON, helperOf } from './about';
import { scriptsOf } from './command';
import { notConnected } from './connect';
import { dressed } from './exe';
import { helperFor } from './helper';
import { icnsOf, plistFor, typesOf, withoutReason } from './macApp';
import { tellOfMissing } from './missing';
import { aboutOf } from './model/about';
import { packSettings, tell } from './model/options';
import { orderedOf, updateFileFor } from './model/update';
import type { PackOptions } from './options';
import { drawnAt, smallerOnes } from './pictures';
import { run } from './run';

export { makeInstaller } from './installer/index';
export type { InstallerOptions, PackOptions, StoreOptions, UpdateSource } from './options';

/** What this package has beside its code: `page.js`, `NOTICES.txt` and `bin/`. */
const OWN = import.meta.dirname;

/** The window for this computer. The one for a Mac is for Apple silicon, and a Windows on ARM runs the one for x64. */
async function windowProgram(): Promise<string> {
  const { platform, arch } = process;
  const name =
    { darwin: 'darwin', win32: 'win32-x64' }[platform as string] ?? `${platform}-${arch}`;
  const path = join(OWN, 'bin', name, `okeru-webview${ENDING}`);
  if (!(await exists(path))) throw new Error(`there is no window for ${name}`);
  return path;
}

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
  const {
    page,
    outdir,
    id,
    version,
    allow,
    mayRun,
    files,
    connect,
    sites,
    command,
    services,
    fileMenu,
    helper: path,
    clickThrough,
    errorLog,
    texts,
    update,
    icon: picture,
    root = '.',
  } = packSettings(options);
  const { manifest } = options;
  if (isIn(outdir, page) || isIn(page, outdir))
    throw new Error('the web app and what is made of it cannot lie in one another');
  if (files !== undefined && allow.files === undefined)
    throw new Error(
      '`files` says which folders, and the app does not say that it uses any: add `files` to `allow`',
    );
  if (update !== undefined) orderedOf(version);
  if ((allow.network === undefined) !== (services.length === 0))
    throw new Error(
      'an app that looks for devices on the network says both why, as `network` in `allow`, and for which `services`, such as _ipp._tcp',
    );
  if (path !== undefined && isIn(path, outdir))
    throw new Error(`the helper lies in ${outdir}, which is written anew. Build it elsewhere`);
  const [host, said, helper] = await Promise.all([
    windowProgram(),
    manifestIn(page, { manifest, icon: picture, root }),
    path === undefined ? undefined : helperFor(path),
  ]);
  said.notes.forEach((note) => tell(note));
  if (allow['any-command'] !== undefined || mayRun !== undefined) {
    const html = await readFile(join(page, 'index.html'), 'utf8');
    if (html !== '' && !hasPolicy(html))
      tell(
        'the page may run commands, and index.html has no Content-Security-Policy. With one, code that gets into the page does not run: https://aozame-io.github.io/okeru/webview/commands#safety',
      );
  }
  const lost = await notConnected(page, connect);
  if (lost !== undefined) tell(lost);
  const { name, names, short, shorts, icon, made, drawing, kinds, links, reuses, shortcuts } = said;
  const { installer: installerTexts, ...windowTexts } = texts ?? {};
  tellOfMissing(windowTexts);
  const about = aboutOf({
    id,
    name,
    names: Object.keys(names).length === 0 ? undefined : names,
    lang: read(Language, said.lang),
    texts: Object.keys(windowTexts).length === 0 ? undefined : windowTexts,
    installerTexts,
    // On a Mac the command opens the app and not its program, whose name has to follow from that of the app (`programIn`)
    program:
      process.platform === 'darwin' ? programNameOf(short) : (command ?? programNameOf(short)),
    command,
    version,
    icon,
    background: colourOf(said.background),
    overlay: said.overlay || undefined,
    clickThrough: clickThrough || undefined,
    errorLog: errorLog || undefined,
    backgroundDark: colourOf(said.backgroundDark),
    kinds,
    links,
    reuses,
    allow: Object.keys(allow),
    runs: mayRun,
    files,
    connect: connect.length > 0 ? connect : undefined,
    sites: sites.length > 0 ? sites : undefined,
    shortcuts,
    fileMenu,
    services,
    helper: helper?.speaks,
    ...(update === undefined ? {} : { update: { ...update, file: updateFileFor() } }),
  });
  const { program } = about;
  const iconsOf = async (sizes: readonly number[]): Promise<ReadonlyMap<number, Uint8Array>> => {
    if (drawing !== undefined) return drawnAt(drawing, sizes);
    return icon === undefined ? new Map() : smallerOnes(await readFile(join(page, icon)), sizes);
  };

  const lay = async (inside: string, executable: string): Promise<void> => {
    await Promise.all([inside, dirname(executable)].map((one) => mkdir(one, { recursive: true })));
    await Promise.all([
      cp(page, join(inside, 'page'), { recursive: true }),
      copyFile(join(OWN, 'page.js'), join(inside, 'page.js')),
      copyFile(join(OWN, 'NOTICES.txt'), join(inside, 'NOTICES.txt')),
      writeFile(join(inside, MARK), JSON.stringify(about)),
      copyFile(host, executable),
    ]);
    if (icon !== undefined && made !== undefined) await writeFile(join(inside, 'page', icon), made);
    await chmod(executable, 0o755);
    if (helper !== undefined) {
      const beside = join(dirname(executable), `${helperOf(program)}${ENDING}`);
      await writeFile(beside, helper.program);
      await chmod(beside, 0o755);
    }
    if (command === undefined) return;
    const scripts = Object.entries(scriptsOf(command, process.platform));
    await mkdir(join(inside, 'bin'), { recursive: true });
    await Promise.all(
      scripts.map(([file, text]) => writeFile(join(inside, 'bin', file), text, { mode: 0o755 })),
    );
  };
  const layIcon = async (inside: string): Promise<void> => {
    if (icon === undefined) return;
    // One that cannot be made smaller may still be one that the window can read
    const [small] = await iconsOf([WINDOW_ICON]).then(
      (icons) => [...icons.values()],
      async () => [made ?? (await readFile(join(page, icon)))],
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
  const silent = withoutReason(allow);
  if (silent.length > 0)
    tell(
      `macOS asks people whether the app may use ${silent.join(', ')}, and shows them why. Say it in \`allow\`, such as { ${silent[0] ?? ''}: 'To …' }`,
    );
  const { info, strings } = plistFor(about, {
    short,
    shorts,
    allow,
    types: await typesOf(fileMenu.flatMap((entry) => entry.files)),
  });
  // Its windows have none, but the tray has
  if (allow.tray !== undefined) await layIcon(inside);
  await Promise.all([
    writeFile(join(contents, 'Info.plist'), info),
    ...[...strings].map(async ([file, text]) => {
      await mkdir(dirname(join(inside, file)), { recursive: true });
      await writeFile(join(inside, file), text);
    }),
    writeFile(join(inside, 'icon.icns'), icnsOf(await iconsOf(MAC_ICONS))),
  ]);
  if (process.arch === 'x64')
    tell('this app opens only on Macs with Apple silicon, and not on those with Intel');
  // Signed by nobody: enough for the Mac that made it, and what others need before they open it at all
  if (helper !== undefined) {
    // What lies in an app is signed before it. It may need what it was allowed, such as to write programs into its memory
    const beside = join(contents, 'MacOS', helperOf(program));
    await run('codesign', '--force', '--preserve-metadata=entitlements', '--sign', '-', beside);
  }
  await run('codesign', '--force', '--sign', '-', app);
  return app;
}
/** Where the helper lies in what `pack` made. */
export function helperIn(packed: string): string {
  const program = programIn(packed);
  return join(dirname(program), `${helperOf(basename(program, ENDING))}${ENDING}`);
}
/** The program in what `pack` made. */
export const programIn = (packed: string): string =>
  packed.endsWith('.app')
    ? join(packed, 'Contents/MacOS', programNameOf(basename(packed, '.app')))
    : packed;
