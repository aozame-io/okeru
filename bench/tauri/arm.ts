/** Apple シリコン用だけで作った okeru の大きさ: `bun bench/tauri/arm.ts`。Tauri と Electron は、言わなければこの形 */
import { join } from 'node:path';

import type { makeInstaller as Installer, pack as Pack } from '../../packages/webview/src/index';
import { bare, makePages, OUT, page, sizeOf } from './pages';

const { makeInstaller, pack } = (await import(
  join(import.meta.dir, 'npm/node_modules/@okeru/webview/dist/index.js')
)) as { makeInstaller: typeof Installer; pack: typeof Pack };
await makePages();
async function measure(name: string, from: string): Promise<void> {
  const app = await pack({
    page: from,
    outdir: join(OUT, `arm-${name}`),
    id: 'io.example.bench',
    version: '1.0.0',
    mac: 'arm64',
  });
  const installer = await makeInstaller({ app, outdir: join(OUT, `arm-${name}-installer`) });
  console.warn(
    `arm ${name} ${JSON.stringify({ installer: await sizeOf(installer), installed: await sizeOf(app) })}`,
  );
}
await measure('page', page);
await measure('bare', bare);
