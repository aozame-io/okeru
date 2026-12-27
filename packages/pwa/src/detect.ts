/** Finds what a build wrote, so that `okeru` works without being told. Node only: it is a part of the command line. */
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { FinishOptions } from './finish';

export type Found = { folder: string } & Pick<FinishOptions, 'also' | 'base'>;

export async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** Next.js writes down how it was built. A server of it serves two folders. */
async function next(root: string): Promise<Found | undefined> {
  let text: string;
  try {
    text = await readFile(join(root, '.next/required-server-files.json'), 'utf8');
  } catch {
    return undefined;
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the file Next.js wrote, of which this knows a part
  const { config } = JSON.parse(text) as { config: { output?: string; basePath?: string } };
  const base = `${config.basePath ?? ''}/`;
  if (config.output === 'export') return { folder: join(root, 'out'), base };
  return {
    folder: join(root, 'public'),
    base,
    also: { '_next/static': join(root, '.next/static') },
  };
}

/** The folders that builds write, when they are a server's: there is not always a page in them. */
const SERVED = ['dist/client', 'build/client', '.output/public'];
const STATIC = ['dist', 'build', 'out'];

/** The folder to finish in the folder of the app. Throws when there is none, or more than one. */
export async function detect(root = '.'): Promise<Found> {
  const byNext = await next(root);
  if (byNext !== undefined) return byNext;
  const there = await Promise.all([
    ...SERVED.map(async (name) => ((await exists(join(root, name))) ? name : undefined)),
    ...STATIC.map(async (name) =>
      (await exists(join(root, name, 'index.html'))) ? name : undefined,
    ),
  ]);
  const [folder, ...more] = there.filter((name) => name !== undefined);
  if (folder === undefined) {
    throw new Error('okeru: there is no built app here. Build it first, or say which folder it is');
  }
  if (more.length > 0) {
    throw new Error(`okeru: say which folder to finish: ${[folder, ...more].join(', ')}`);
  }
  return { folder: join(root, folder) };
}
