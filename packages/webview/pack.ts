/**
 * npm に出す形を dist に書き出す: `mise run build:webview`。先に bin/ に窓が要る（host.ts）。
 * `--all` を付けると、4 つの窓が全部そろっていなければ落とす（npm に出すとき）。
 */
import { chmod, cp, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { writeConfigSchema } from '../config/schema';
import { pictureDecoders } from '../core/build/pictureDecoders';
import { bundledNotices } from '../core/build/publishedTypes';
import { notices } from './notices';
import { writeTypes } from './types';

const OWN = import.meta.dir;
const DIST = join(OWN, 'dist');
const WINDOWS = [
  'darwin/okeru-webview',
  'win32-x64/okeru-webview.exe',
  'linux-x64/okeru-webview',
  'linux-arm64/okeru-webview',
];

async function bundle(config: Bun.BuildConfig): Promise<void> {
  const built = await Bun.build(config);
  if (!built.success) throw new Error('okeru-webview was not built');
}

const found = await Promise.all(WINDOWS.map((path) => Bun.file(join(OWN, 'bin', path)).exists()));
const missing = WINDOWS.filter((_, at) => found[at] !== true);
if (missing.length === WINDOWS.length || (process.argv.includes('--all') && missing.length > 0))
  throw new Error(`窓が無い: ${missing.join('、')}（mise run build:window）`);

await rm(DIST, { recursive: true, force: true });
await bundle({
  entrypoints: ['index', 'cli', 'config', 'vite', 'test'].map((name) =>
    join(OWN, `src/${name}.ts`),
  ),
  target: 'node',
  splitting: true,
  plugins: [pictureDecoders],
  outdir: DIST,
});
await bundle({
  entrypoints: ['page', 'inPage', 'files', 'inPage/helper'].map((name) =>
    join(OWN, `src/${name}.ts`),
  ),
  target: 'browser',
  minify: { whitespace: true, syntax: true },
  naming: '[name].[ext]',
  outdir: DIST,
});
// 試験のときだけ、アプリの写しに足す（src/test.ts）
await bundle({
  entrypoints: [join(OWN, 'src/test/driver.ts')],
  target: 'browser',
  format: 'iife',
  minify: { whitespace: true, syntax: true },
  outdir: DIST,
});
await writeTypes(DIST);
// 作るときに動く所の分。アプリに入る NOTICES.txt とは別
await Bun.write(join(DIST, 'THIRD_PARTY_NOTICES.md'), await bundledNotices('@okeru/webview'));
await writeConfigSchema(DIST);
await Bun.write(join(DIST, 'NOTICES.txt'), await notices());
await cp(join(OWN, 'bin'), join(DIST, 'bin'), { recursive: true });
// Actions の受け渡しでは、動かしてよいという印が落ちる
await Promise.all(
  WINDOWS.filter((_, at) => found[at] === true).map((path) =>
    chmod(join(DIST, 'bin', path), 0o755),
  ),
);
