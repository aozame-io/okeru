/**
 * Makes of an app that `pack` wrote what other people install it with. It is a step of its own, so that the app can be signed
 * before.
 */
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { MARK, type About, type Installer } from '../about';
import { makeDeb } from './deb';
import { makeDmg } from './dmg';
import { makePkg } from './pkg';
import { makeSetup } from './setup';

export type InstallerOptions = {
  /** What `pack` gave, or the folder that it wrote. */
  app: string;
  /** Where the installer is written. */
  outdir: string;
  /** Who makes the app, such as `Example <hello@example.com>`. The systems show it. */
  maker?: string;
  /**
   * Whoever installs the app can choose: only for oneself or for everyone, and on Windows the folder. On a Mac this makes a `.pkg`
   * instead of a `.dmg`. Without it, Windows asks nothing and installs the app at once.
   */
  choices?: boolean;
  /** The path of the terms of the app, a text. One has to agree to them, except in a `.dmg` and on Linux, where they lie beside the app. */
  license?: string;
  /** The path of a text that is shown first, on Windows and in a `.pkg`. */
  welcome?: string;
  /** The path of a PNG picture: on Windows at the side (164 by 314), in a `.dmg` (640 by 400) and in a `.pkg` behind it. */
  picture?: string;
};

async function aboutIn(home: string): Promise<About | undefined> {
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- pack が書いたもの
    return JSON.parse(await readFile(join(home, MARK), 'utf8')) as About;
  } catch {
    return undefined;
  }
}

/** Gives the path of the installer: a `.dmg` or a `.pkg` on a Mac, `-setup.exe` on Windows and a `.deb` on Linux. */
export async function makeInstaller(options: InstallerOptions): Promise<string> {
  const { app, outdir, maker, choices = false, license, welcome, picture } = options;
  const names = await readdir(app).catch(() => []);
  const [bundle = app] = names
    .filter((name) => name.endsWith('.app'))
    .map((name) => join(app, name));
  const beside = names.length === 0 ? dirname(app) : app;
  const home = process.platform === 'darwin' ? join(bundle, 'Contents/Resources') : beside;
  const about = await aboutIn(home);
  if (about === undefined) throw new Error(`there is no app in ${app}. Make it first`);
  await mkdir(outdir, { recursive: true });
  const installer: Installer = {
    about,
    home,
    maker: maker ?? about.name,
    choices,
    outdir,
    ...(license === undefined ? {} : { license }),
    ...(welcome === undefined ? {} : { welcome: await readFile(welcome, 'utf8') }),
    ...(picture === undefined ? {} : { picture }),
  };
  if (process.platform === 'darwin')
    return choices ? makePkg(installer, bundle) : makeDmg(installer, bundle);
  return process.platform === 'win32' ? makeSetup(installer) : makeDeb(installer);
}
