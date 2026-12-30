import { chmod, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import type { Made } from './made';

/** What stands in for the browser writes down where it was sent. */
export async function browser({
  folder,
}: Made): Promise<{ PATH?: string; visited: () => Promise<string[]> }> {
  if (process.platform !== 'linux') return { visited: () => Promise.resolve([]) };
  const [bin, file] = [join(folder, 'bin'), join(folder, 'visited')];
  await mkdir(bin);
  await Bun.write(join(bin, 'xdg-open'), `#!/bin/sh\necho "$1" >> '${file}'\n`);
  await chmod(join(bin, 'xdg-open'), 0o755);
  await Bun.write(file, '');
  return {
    PATH: `${bin}:${process.env['PATH'] ?? ''}`,
    async visited() {
      const text = await Bun.file(file).text();
      return text.split('\n').filter((line) => line !== '');
    },
  };
}
