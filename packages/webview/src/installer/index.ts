/**
 * Makes of an app that `pack` wrote what other people install it with. It is a step of its own, so that the app can be signed
 * before.
 */
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { aboutIn, type Installer, installerOf } from '../model/about';
import { installerSettings } from '../model/options';
import type { InstallerOptions } from '../options';
import { updateKeyOf, writeUpdate } from '../update/sign';
import { makeDeb } from './deb';
import { makeDmg } from './dmg';
import { makePkg } from './pkg';
import { makeSetup } from './setup';

/** Gives the path of the installer: a `.dmg` or a `.pkg` on a Mac, `-setup.exe` on Windows and a `.deb` on Linux. */
export async function makeInstaller(options: InstallerOptions): Promise<string> {
  const { app, outdir, maker, choices, license, welcome, picture } = installerSettings(options);
  const names = await readdir(app).catch(() => []);
  const [bundle = app] = names
    .filter((name) => name.endsWith('.app'))
    .map((name) => join(app, name));
  const beside = names.length === 0 ? dirname(app) : app;
  const home = process.platform === 'darwin' ? join(bundle, 'Contents/Resources') : beside;
  const about = await aboutIn(home);
  if (about === undefined) throw new Error(`there is no app in ${app}. Make it first`);
  const key = await updateKeyOf(about);
  await mkdir(outdir, { recursive: true });
  const installer = installerOf({
    about,
    home,
    maker: maker ?? about.name,
    choices,
    outdir,
    license,
    welcome: welcome === undefined ? undefined : await readFile(welcome, 'utf8'),
    picture,
  });
  const isMac = process.platform === 'darwin';
  const path = await (isMac ? forMac(installer, bundle) : forOthers(installer));
  if (key !== undefined) await writeUpdate(about, key, path, isMac ? bundle : undefined);
  return path;
}

const forMac = (installer: Installer, app: string): Promise<string> =>
  installer.choices ? makePkg(installer, app) : makeDmg(installer, app);
const forOthers = (installer: Installer): Promise<string> =>
  process.platform === 'win32' ? makeSetup(installer) : makeDeb(installer);
