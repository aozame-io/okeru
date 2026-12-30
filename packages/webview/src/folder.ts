/** The folder that something is made in. */
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { MARK } from './about';
import { exists } from './model/manifest';

/** Removes what was made here before, and nothing else. `marked`: the folder in it that has the mark. */
export async function clear(folder: string, marked: string): Promise<void> {
  if (!(await exists(folder))) return;
  const names = await readdir(folder);
  if (names.length > 0 && !(await exists(join(marked, MARK))))
    throw new Error(`${folder} has other things in it. Choose a new folder`);
  await rm(folder, { recursive: true });
}
