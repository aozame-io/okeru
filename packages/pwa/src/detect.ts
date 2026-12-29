/** Finds what a build wrote, so that `okeru` works without being told. Node only: it is a part of the command line. */
import { access, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

import type { FinishOptions } from './finish';
import { NextBuild } from './model/others';
import { readJson } from './model/read';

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
  const built = readJson(NextBuild, text);
  if (built === undefined) {
    throw new Error(
      'okeru: .next/required-server-files.json is not as Next.js writes it. Build again, or say which folder to use',
    );
  }
  const { config } = built;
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

/** Every folder in the folder of the app that a build wrote. */
export async function foundIn(root = '.'): Promise<Found[]> {
  const byNext = await next(root);
  if (byNext !== undefined) return [byNext];
  const there = await Promise.all([
    ...SERVED.map(async (name) => ((await exists(join(root, name))) ? name : undefined)),
    ...STATIC.map(async (name) =>
      (await exists(join(root, name, 'index.html'))) ? name : undefined,
    ),
  ]);
  return there.filter((name) => name !== undefined).map((name) => ({ folder: join(root, name) }));
}

/** The one folder there is. Throws when there are more. */
export function onlyOne(
  [found, ...more]: readonly Found[],
  what: 'finish' | 'look at',
  root: string,
): Found | undefined {
  if (found !== undefined && more.length > 0) {
    const names = [found, ...more].map(({ folder }) => relative(root, folder));
    throw new Error(`okeru: say which folder to ${what}: ${names.join(', ')}`);
  }
  return found;
}

/** The folder to finish in the folder of the app. Throws when there is none, or more than one. */
export async function detect(root = '.'): Promise<Found> {
  const found = onlyOne(await foundIn(root), 'finish', root);
  if (found === undefined) {
    throw new Error('okeru: there is no built app here. Build it first, or say which folder it is');
  }
  return found;
}
