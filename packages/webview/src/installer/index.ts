/**
 * Makes of an app that `pack` wrote what other people install it with, and signs both on the way. It is a step of its own, so that
 * the app can be signed in another way before.
 */
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { Localized } from '../../../core/src/languages';
import { helperOf } from '../about';
import { type About, aboutIn, type Installer, installerOf } from '../model/about';
import { installerSettings, type SignSettings } from '../model/options';
import type { InstallerOptions } from '../options';
import { signWith } from '../signing/command';
import { withMacSigner } from '../signing/mac';
import { withWindowsSigner } from '../signing/windows';
import { updateKeyOf, writeUpdate } from '../update/sign';
import { makeDeb } from './deb';
import { makeDmg } from './dmg';
import { makePkg } from './pkg';
import { makeSetup } from './setup';
import { makeForStore, tryForStore } from './store';

/** What `pack` wrote, and where it lies. `bundle`: the app of a Mac. */
async function appIn(app: string): Promise<{ about: About; home: string; bundle: string }> {
  const names = await readdir(app).catch(() => []);
  const [bundle = app] = names
    .filter((name) => name.endsWith('.app'))
    .map((name) => join(app, name));
  const beside = names.length === 0 ? dirname(app) : app;
  const home = process.platform === 'darwin' ? join(bundle, 'Contents/Resources') : beside;
  const about = await aboutIn(home);
  if (about === undefined) throw new Error(`there is no app in ${app}. Make it first`);
  if (about.dev !== undefined)
    throw new Error(
      `the app in ${app} is one of \`okeru-webview dev\`. Hand out one that is built`,
    );
  return { about, home, bundle };
}

/** Has Windows open the app as if it came from the Store, without making a package. Gives the folder that it is in. */
export async function tryInstaller(options: InstallerOptions): Promise<string> {
  const { app, outdir, store } = installerSettings(options);
  if (store === undefined) throw new Error('only an app for the Store can be tried like this');
  return tryForStore({ ...(await appIn(app)), outdir, store });
}

/** Gives the path of the installer: a `.dmg` or a `.pkg` on a Mac, `-setup.exe` on Windows and a `.deb` on Linux. With `store`, an `.msix`. */
export async function makeInstaller(options: InstallerOptions): Promise<string> {
  const { app, outdir, maker, choices, license, welcome, picture, sign, store } =
    installerSettings(options);
  const { about, home, bundle } = await appIn(app);
  if (store !== undefined) {
    await mkdir(outdir, { recursive: true });
    return makeForStore({ about, home, outdir, store });
  }
  const key = await updateKeyOf(about);
  await mkdir(outdir, { recursive: true });
  const installer = installerOf({
    about,
    home,
    maker: maker ?? about.name,
    choices,
    outdir,
    license,
    welcome: welcome === undefined ? undefined : await textsAt(welcome),
    picture,
  });
  const how = sign === true ? {} : sign;
  const isMac = process.platform === 'darwin';
  const path = await (isMac ? forMac(installer, bundle, how) : forOthers(installer, how));
  // As it is handed out, with what signed it
  if (key !== undefined) await writeUpdate(about, key, path, isMac ? bundle : undefined);
  return path;
}

/** What is in each of these files. */
async function textsAt(paths: Localized): Promise<Localized> {
  if (typeof paths === 'string') return readFile(paths, 'utf8');
  const all = Object.entries(paths).map(
    async ([language, path]) => [language, await readFile(path, 'utf8')] as const,
  );
  return Object.fromEntries(await Promise.all(all));
}

type How = SignSettings | false;

function forMac(installer: Installer, app: string, how: How): Promise<string> {
  const { about, choices } = installer;
  if (how === false) return choices ? makePkg(installer, app) : makeDmg(installer, app);
  return withMacSigner(choices, how.mac, async (signer) => {
    await signer.signApp(app, about);
    const path = choices
      ? await makePkg(installer, app, signer.forPkg)
      : await makeDmg(installer, app);
    if (!choices) await signer.signDisk(path);
    await signer.notarize(path);
    return path;
  });
}

function forWindows(installer: Installer, how: How): Promise<string> {
  if (how === false) return makeSetup(installer);
  return withWindowsSigner(how.windows, async (command) => {
    const { home, about } = installer;
    await signWith(command, join(home, `${about.program}.exe`));
    if (about.helper !== undefined)
      await signWith(command, join(home, `${helperOf(about.program)}.exe`));
    const path = await makeSetup(installer, command);
    await signWith(command, path);
    return path;
  });
}
const forOthers = (installer: Installer, how: How): Promise<string> =>
  process.platform === 'win32' ? forWindows(installer, how) : makeDeb(installer);
