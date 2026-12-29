/** size.ts が、組み立てた @okeru/webview ごとに別のプロセスで呼ぶ。ほぼ空のアプリを作り、大きさを JSON で出す */
import { cp, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { makeInstaller as Installer, pack as Pack } from '../../packages/webview/src/index';

const [webview = '', out = ''] = process.argv.slice(2);
const { makeInstaller, pack } = (await import(join(webview, 'dist/index.js'))) as {
  makeInstaller: typeof Installer;
  pack: typeof Pack;
};
async function sizeOf(path: string): Promise<number> {
  const found = await stat(path);
  if (!found.isDirectory()) return found.size;
  const inside = await Promise.all((await readdir(path)).map((name) => sizeOf(join(path, name))));
  return inside.reduce((all, one) => all + one, 0);
}
await rm(out, { recursive: true, force: true });
const page = join(out, 'page');
await cp(join(import.meta.dir, 'page'), page, { recursive: true });
// Mac は Apple シリコン用だけ。0.1.0 は、言わないと Intel との両対応になる
const mac = process.platform === 'darwin' ? { mac: 'arm64' as const } : {};
const app = await pack({
  page,
  outdir: join(out, 'app'),
  id: 'io.example.bench',
  version: '1.0.0',
  ...mac,
});
const installer = await makeInstaller({ app, outdir: join(out, 'installer') });
// Linux と Windows では、ウィンドウのファイルそのものを返す。Mac では .app
const programs =
  process.platform === 'darwin'
    ? await Array.fromAsync(new Bun.Glob('Contents/MacOS/*').scan({ cwd: app, absolute: true }))
    : [app];
const installed = process.platform === 'darwin' ? app : dirname(app);
console.warn(
  JSON.stringify({
    window: await sizeOf(programs[0] ?? ''),
    installer: await sizeOf(installer),
    installed: await sizeOf(installed),
  }),
);
