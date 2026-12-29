/** 同じ画面を Electron のアプリにする。包む道具は electron-builder で、設定は electron/builder.json */
import { basename, join } from 'node:path';

import { OUT } from './pages';

const OWN = join(import.meta.dir, 'electron');
type Env = Record<string, string>;
/** `from` の画面を `out/<name>` に包む。`more` は `--dir`（インストーラーを作らない）など */
export async function electron(
  from: string,
  name: string,
  env: Env = {},
  more: readonly string[] = [],
): Promise<string> {
  const outdir = join(OUT, name);
  const { default: base } = (await import('./electron/builder.json')) as { default: object };
  const config = {
    ...base,
    files: [
      'main.mjs',
      'preload.cjs',
      'package.json',
      { from: `../out/${basename(from)}`, to: 'page' },
    ],
    directories: { output: `../out/${name}` },
  };
  const path = join(OUT, `${name}.json`);
  await Bun.write(path, JSON.stringify(config));
  const cli = [process.execPath, join(OWN, 'node_modules/electron-builder/cli.js')];
  const did = await Bun.$`${[...cli, '--config', path, ...more]}`
    .cwd(OWN)
    .env({ ...process.env, ...env })
    .nothrow()
    .quiet();
  if (did.exitCode !== 0) throw new Error(did.stdout.toString() + did.stderr.toString());
  return outdir;
}
export const electronProgram = (outdir: string): string =>
  ({
    darwin: join(outdir, 'mac-arm64/bench-electron.app/Contents/MacOS/bench-electron'),
    win32: join(outdir, 'win-unpacked/bench-electron.exe'),
  })[process.platform as string] ?? join(outdir, 'linux-unpacked/bench-electron');
