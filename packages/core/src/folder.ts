/** The folder that something is made in. */
import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

/** Only this tells what was made here from what somebody else has put there. */
export const MARK = 'okeru.json';

export async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Removes what was made here before, and nothing else. `marked`: the folder in it that has the mark. */
export async function clear(folder: string, marked: string): Promise<void> {
  if (!(await exists(folder))) return;
  const names = await readdir(folder);
  if (names.length > 0 && !(await exists(join(marked, MARK))))
    throw new Error(`${folder} has other things in it. Choose a new folder`);
  await rm(folder, { recursive: true });
}
