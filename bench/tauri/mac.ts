/** Mac での大きさだけを、両対応と 1 種類で比べる: `bun bench/tauri/mac.ts`。AFTER に、測る @okeru/webview の dist/index.js を渡す。 */
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { makeInstaller as Installer, pack as Pack } from '../../packages/webview/src/index';

const { makeInstaller, pack } = (await import(process.env['AFTER'] ?? '')) as {
  makeInstaller: typeof Installer;
  pack: typeof Pack;
};
const OWN = import.meta.dir;
const OUT = join(OWN, 'out');
const page = join(OUT, 'bare');
const CLI = [process.execPath, 'x', '--bun', '@tauri-apps/cli@2'];
async function sizeOf(path: string): Promise<number> {
  const found = await stat(path);
  if (!found.isDirectory()) return found.size;
  const inside = await Promise.all((await readdir(path)).map((name) => sizeOf(join(path, name))));
  return inside.reduce((all, one) => all + one, 0);
}

await rm(OUT, { recursive: true, force: true });
await mkdir(page, { recursive: true });
await Promise.all(
  ['manifest.webmanifest', 'icon.png'].map((name) =>
    Bun.write(join(page, name), Bun.file(join(OWN, 'page', name))),
  ),
);
await Bun.write(join(page, 'index.html'), '<!doctype html><title>Bench</title>');

type Sizes = { whole: number; installer: number };
async function okeru(name: string, mac?: 'arm64' | 'x64'): Promise<Sizes> {
  const app = await pack({
    page,
    outdir: join(OUT, name),
    id: 'io.example.bench',
    version: '1.0.0',
    ...(mac === undefined ? {} : { mac }),
  });
  const installer = await makeInstaller({ app, outdir: join(OUT, `${name}-installer`) });
  return { whole: await sizeOf(app), installer: await sizeOf(installer) };
}
async function tauri(target: string): Promise<Sizes> {
  const config = JSON.stringify({ build: { frontendDist: '../out/bare' } });
  const folder = join(OUT, 'target');
  const env = { ...process.env, CARGO_TARGET_DIR: folder };
  await Bun.$`${CLI} build --target ${target} --bundles app,dmg --config ${config}`
    .cwd(OWN)
    .env(env)
    .quiet();
  const bundle = join(folder, target, 'release/bundle');
  const [disk = ''] = await Array.fromAsync(new Bun.Glob('dmg/*.dmg').scan(bundle));
  return {
    whole: await sizeOf(join(bundle, 'macos/bench-tauri.app')),
    installer: await sizeOf(join(bundle, disk)),
  };
}

await Bun.$`${CLI} icon ${join(OWN, 'page/icon.png')}`.cwd(OWN).quiet();
await Bun.$`rustup target add aarch64-apple-darwin x86_64-apple-darwin`;
const result = {
  okeruBoth: await okeru('both'),
  okeruArm: await okeru('arm', 'arm64'),
  okeruIntel: await okeru('intel', 'x64'),
  tauriArm: await tauri('aarch64-apple-darwin'),
  tauriBoth: await tauri('universal-apple-darwin'),
};
console.warn(JSON.stringify(result, null, 2));
