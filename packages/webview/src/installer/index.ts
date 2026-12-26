/**
 * Makes of an app that `pack` wrote what other people install it with. It is a step of its own, so that the app can be signed
 * before.
 */
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { MARK, type About } from '../about';
import { makeDeb } from './deb';
import { makeDmg } from './dmg';
import { makeSetup } from './setup';

export type InstallerOptions = {
  /** What `pack` gave, or the folder that it wrote. */
  app: string;
  /** Where the installer is written. */
  outdir: string;
  /** Who makes the app, such as `Example <hello@example.com>`. The systems show it. */
  maker?: string;
};

async function aboutIn(home: string): Promise<About | undefined> {
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- pack が書いたもの
    return JSON.parse(await readFile(join(home, MARK), 'utf8')) as About;
  } catch {
    return undefined;
  }
}

/** Gives the path of the installer: a `.dmg` on a Mac, `-setup.exe` on Windows and a `.deb` on Linux. */
export async function makeInstaller({ app, outdir, maker }: InstallerOptions): Promise<string> {
  const names = await readdir(app).catch(() => []);
  const [bundle = app] = names
    .filter((name) => name.endsWith('.app'))
    .map((name) => join(app, name));
  const home =
    process.platform === 'darwin'
      ? join(bundle, 'Contents/Resources')
      : names.length === 0
        ? dirname(app)
        : app;
  const about = await aboutIn(home);
  if (about === undefined) throw new Error(`there is no app in ${app}. Make it first`);
  await mkdir(outdir, { recursive: true });
  const installer = { about, home, maker: maker ?? about.name, outdir };
  if (process.platform === 'darwin') return makeDmg(installer, bundle);
  return process.platform === 'win32' ? makeSetup(installer) : makeDeb(installer);
}
