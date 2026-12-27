/** 同じ画面を 2 つの窓のアプリにして、大きさと、作るのにかかる時間を出す: `bun bench/tauri/build.ts`。AFTER と BEFORE に、比べる 2 つの @okeru/webview の dist/index.js を渡す。 */
import { chmod, cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { makeInstaller, pack, programIn } from '../../packages/webview/src/index';

const OWN = import.meta.dir;
/** `bunx` と書くと、Windows では Tauri の CLI が自分の名前を引数と間違える */
const CLI = [process.execPath, 'x', '--bun', '@tauri-apps/cli@2'];
const OUT = join(OWN, 'out');
const page = join(OUT, 'page');
const timed = async <T>(task: () => Promise<T>): Promise<[T, number]> => {
  const start = performance.now();
  const made = await task();
  return [made, Math.round(performance.now() - start)];
};
async function sizeOf(path: string): Promise<number> {
  const found = await stat(path);
  if (!found.isDirectory()) return found.size;
  const inside = await Promise.all((await readdir(path)).map((name) => sizeOf(join(path, name))));
  return inside.reduce((all, one) => all + one, 0);
}

await rm(OUT, { recursive: true, force: true });
await mkdir(join(page, 'part'), { recursive: true });
await Bun.build({ entrypoints: [join(OWN, 'page/index.html')], outdir: page, minify: true });
await Promise.all(
  ['manifest.webmanifest', 'icon.png'].map((name) =>
    Bun.write(join(page, name), Bun.file(join(OWN, 'page', name))),
  ),
);
// よくあるアプリの部品: 4 KB ほどのコードを 200 個と、半分だけ縮む 8 MB（wasm や画像の代わり）
await Promise.all(
  Array.from({ length: 200 }, (_, at) =>
    Bun.write(
      join(page, 'part', `${String(at)}.js`),
      Array.from(
        { length: 60 },
        (__, line) =>
          `export const value${String(at)}_${String(line)} = ${String((at * 7919 + line * 104_729) % 1_000_003)};`,
      ).join('\n'),
    ),
  ),
);
let seed = 1;
const large = new Uint8Array(8 * 1024 * 1024).map((_, at) => {
  seed = (seed * 48_271) % 2_147_483_647;
  return at % 128 < 64 ? seed & 255 : 0;
});
await Bun.write(join(page, 'large.bin'), large);

/** 画面がほとんど無いアプリ。窓そのものの大きさが分かる */
const bare = join(OUT, 'bare');
await mkdir(bare);
await Promise.all(
  ['manifest.webmanifest', 'icon.png'].map((name) =>
    Bun.write(join(bare, name), Bun.file(join(OWN, 'page', name))),
  ),
);
await Bun.write(join(bare, 'index.html'), '<!doctype html><title>Bench</title>');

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
/** 機能を足す前と、npm に出した版 */
const old = (await import(process.env['BEFORE'] ?? '')) as Webview;
const now = (await import(process.env['AFTER'] ?? '')) as Webview;
const result = {
  before: await okeru(page, 'before', old),
  okeru: await okeru(page, 'okeru', now),
  tauri: await tauri(page, 'tauri'),
  beforeBare: await okeru(bare, 'before-bare', old),
  okeruBare: await okeru(bare, 'okeru-bare', now),
  tauriBare: await tauri(bare, 'tauri-bare'),
};
await Bun.write(join(OUT, 'built.json'), JSON.stringify(result, null, 2));
console.warn(JSON.stringify(result, null, 2));
