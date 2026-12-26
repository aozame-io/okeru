/**
 * npm に出す形を dist に書き出す: `mise run build:webview`。先に bin/ に窓が要る（host.ts）。
 * `--all` を付けると、4 つの窓が全部そろっていなければ落とす（npm に出すとき）。
 */
import { chmod, cp, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { notices } from './notices';

const OWN = import.meta.dir;
const DIST = join(OWN, 'dist');
const WINDOWS = [
  'darwin/okeru-webview',
  'win32-x64/okeru-webview.exe',
  'linux-x64/okeru-webview',
  'linux-arm64/okeru-webview',
];

async function bundle(config: Bun.BuildConfig): Promise<Bun.BuildArtifact[]> {
  const built = await Bun.build(config);
  if (!built.success) throw new Error('okeru-webview was not built');
  return built.outputs;
}

const found = await Promise.all(WINDOWS.map((path) => Bun.file(join(OWN, 'bin', path)).exists()));
const missing = WINDOWS.filter((_, at) => found[at] !== true);
if (missing.length === WINDOWS.length || (process.argv.includes('--all') && missing.length > 0))
  throw new Error(`窓が無い: ${missing.join('、')}（mise run build:window）`);

await rm(DIST, { recursive: true, force: true });
await bundle({
  entrypoints: [join(OWN, 'src/index.ts'), join(OWN, 'src/cli.ts')],
  target: 'node',
  splitting: true,
  outdir: DIST,
});
await bundle({
  entrypoints: [join(OWN, 'src/page.ts'), join(OWN, 'src/inPage.ts')],
  target: 'browser',
  minify: { whitespace: true, syntax: true },
  outdir: DIST,
});
const typed = await bundle({
  entrypoints: [join(OWN, 'src/index.ts'), join(OWN, 'src/inPage.ts')],
  target: 'node',
  dts: true,
});
const types = typed.filter(({ kind }) => kind === 'declaration');
if (types.length === 0) throw new Error('the types were not built');
await Promise.all(types.map((file) => Bun.write(join(DIST, file.path), file)));
await Bun.write(join(DIST, 'NOTICES.txt'), await notices());
await cp(join(OWN, 'bin'), join(DIST, 'bin'), { recursive: true });
// Actions の受け渡しでは、動かしてよいという印が落ちる
await Promise.all(
  WINDOWS.filter((_, at) => found[at] === true).map((path) =>
    chmod(join(DIST, 'bin', path), 0o755),
  ),
);
