/** 同じ画面を 2 つの窓のアプリにして、大きさと、作るのにかかる時間を出す: `bun bench/tauri/build.ts`。AFTER に、測る @okeru/webview の dist/index.js を渡す。 */
import { chmod, cp, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { makeInstaller, pack, programIn } from '../../packages/webview/src/index';
import { electron, electronProgram } from './electron';
import { bare, makePages, OUT, page, sizeOf } from './pages';

const OWN = import.meta.dir;
/** `bunx` と書くと、Windows では Tauri の CLI が自分の名前を引数と間違える */
const CLI = [process.execPath, 'x', '--bun', '@tauri-apps/cli@2'];
const timed = async <T>(task: () => Promise<T>): Promise<[T, number]> => {
  const start = performance.now();
  const made = await task();
  return [made, Math.round(performance.now() - start)];
};

await makePages();

type Sizes = { program: string; window: number; whole: number; installer: number; ms: number };
type Webview = {
  pack: typeof pack;
  makeInstaller: typeof makeInstaller;
  programIn: typeof programIn;
};
async function okeru(from: string, name: string, by: Webview): Promise<Sizes> {
  const outdir = join(OUT, name);
  const [app, ms] = await timed(() =>
    by.pack({ page: from, outdir, id: `io.example.bench${name}`, version: '1.0.0' }),
  );
  const installer = await by.makeInstaller({ app, outdir: join(OUT, `${name}-installer`) });
  const program = by.programIn(app);
  return {
    program,
    window: await sizeOf(program),
    whole: await sizeOf(outdir),
    installer: await sizeOf(installer),
    ms,
  };
}
const ending = process.platform === 'win32' ? '.exe' : '';
const bundles =
  { darwin: 'app,dmg', win32: 'nsis', linux: 'deb' }[process.platform as string] ?? '';
/** `level`: 最適化の向き。`s` が大きさ、`3` が速さ */
async function tauri(from: string, name: string, level = 's'): Promise<Sizes> {
  const target = join(OUT, 'target', level);
  const env = { ...process.env, CARGO_TARGET_DIR: target, CARGO_PROFILE_RELEASE_OPT_LEVEL: level };
  // `D:\…` は、Tauri には D という名前の Web の住所に見える
  const frontendDist = `../out/${basename(from)}`;
  const config = JSON.stringify({ build: { frontendDist } });
  await rm(join(target, 'release/bundle'), { recursive: true, force: true });
  const [, ms] = await timed(() =>
    Bun.$`${CLI} build --bundles ${bundles} --config ${config}`.cwd(OWN).env(env).quiet(),
  );
  // Mac では .app の中のものを開く。中に無いと、画面のある普通のアプリとして扱われない
  const isMac = process.platform === 'darwin';
  const app = join(OUT, `${name}.app`);
  if (isMac)
    await cp(join(target, 'release/bundle/macos/bench-tauri.app'), app, { recursive: true });
  const program = isMac ? join(app, 'Contents/MacOS/bench-tauri') : join(OUT, `${name}${ending}`);
  if (!isMac) await Bun.write(program, Bun.file(join(target, 'release', `bench-tauri${ending}`)));
  await chmod(program, 0o755);
  const found = await Array.fromAsync(
    new Bun.Glob('{deb,dmg,nsis}/*.{deb,dmg,exe}').scan({
      cwd: join(target, 'release/bundle'),
      absolute: true,
    }),
  );
  const window = await sizeOf(program);
  return {
    program,
    window,
    whole: isMac ? await sizeOf(app) : window,
    installer: await sizeOf(found[0] ?? ''),
    ms,
  };
}

await Bun.$`${CLI} icon ${join(OWN, 'page/icon.png')}`.cwd(OWN).quiet();
const now = (await import(process.env['AFTER'] ?? '')) as Webview;
const result = {
  okeru: await okeru(page, 'okeru', now),
  tauri: await tauri(page, 'tauri'),
  electron: { program: electronProgram(await electron(page, 'electron', {}, ['--dir'])) },
  okeruBare: await okeru(bare, 'okeru-bare', now),
  tauriBare: await tauri(bare, 'tauri-bare'),
};
await Bun.write(join(OUT, 'built.json'), JSON.stringify(result, null, 2));
console.warn(JSON.stringify(result, null, 2));
