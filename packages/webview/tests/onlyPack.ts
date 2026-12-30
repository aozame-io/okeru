/** The package with a window that is only a file, for what is not about the window. */
import { join } from 'node:path';

import type { pack as Pack } from '../src/index';

export async function packIn(own: string): Promise<typeof Pack> {
  await Bun.build({
    entrypoints: [join(import.meta.dir, '../src/index.ts')],
    target: 'node',
    outdir: own,
  });
  const ending = process.platform === 'win32' ? '.exe' : '';
  const names = ['darwin', 'win32-x64', `${process.platform}-${process.arch}`];
  await Promise.all([
    ...names.map((name) => Bun.write(join(own, 'bin', name, `okeru-webview${ending}`), 'window')),
    Bun.write(join(own, 'page.js'), 'added'),
    Bun.write(join(own, 'NOTICES.txt'), 'notices'),
  ]);
  const { pack } = (await import(join(own, 'index.js'))) as { pack: typeof Pack };
  return pack;
}
