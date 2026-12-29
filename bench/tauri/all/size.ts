/** okeru の全部入りに近い公式のプラグインを足した Tauri の大きさ: `bun bench/tauri/all/size.ts`。画面はほぼ空 */
import { join } from 'node:path';

import { makePages, OUT, sizeOf } from '../pages';

const OWN = import.meta.dir;
const TAURI = join(OWN, '../npm/node_modules/@tauri-apps/cli/tauri.js');
const target = join(OUT, 'all-target');
const bundles =
  { darwin: 'app,dmg', win32: 'nsis', linux: 'deb' }[process.platform as string] ?? '';
await makePages();
await Bun.$`${process.execPath} ${TAURI} icon ${join(OWN, '../page/icon.png')}`
  .cwd(join(OWN, '..'))
  .quiet();
await Bun.$`${process.execPath} ${TAURI} build --bundles ${bundles}`.cwd(OWN).env({
  ...process.env,
  CARGO_TARGET_DIR: target,
  RUSTUP_TOOLCHAIN: '1.100.1',
  TAURI_BUNDLER_DMG_IGNORE_CI: 'true',
});
const release = join(target, 'release');
const [installer = ''] = await Array.fromAsync(
  new Bun.Glob('bundle/**/*.{deb,dmg,exe}').scan({ cwd: release, absolute: true }),
);
const program = join(release, `bench-tauri-all${process.platform === 'win32' ? '.exe' : ''}`);
console.warn(
  `all ${JSON.stringify({ program: await sizeOf(program), installer: await sizeOf(installer) })}`,
);
