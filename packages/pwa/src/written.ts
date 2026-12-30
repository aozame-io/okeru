/** Writes the files of a module that is made while the app is built. Whoever reads one meanwhile gets all of the old or all of the new. */
import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

/** How long another program may have the file open. The page reads it, and a scanner for viruses looks at what is new. */
const LONGEST = 5000;
const HELD = new Set(['EPERM', 'EACCES', 'EBUSY']);

/** Windows does not replace a file that somebody has open just then. */
async function replaced(from: string, to: string, end = Date.now() + LONGEST): Promise<void> {
  try {
    await rename(from, to);
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? String(error.code) : '';
    if (process.platform !== 'win32' || !HELD.has(code) || Date.now() > end) throw error;
    await appendFile(process.env['HELD'] ?? 'held.txt', `held ${code} ${to}\n`);
    await setTimeout(20);
    await replaced(from, to, end);
  }
}

/** What has changed. */
export type Changed = { isChanged: boolean; hasOtherTypes: boolean };
export async function written(
  folder: string,
  files: Readonly<Record<string, string | Uint8Array>>,
): Promise<Changed> {
  const changed = await Promise.all(
    Object.entries(files).map(async ([name, wanted]) => {
      const path = join(folder, name);
      const before = await readFile(path).catch(() => undefined);
      if (before?.equals(Buffer.from(wanted)) === true) return [];
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.new`, wanted);
      await replaced(`${path}.new`, path);
      return [name];
    }),
  );
  const names = changed.flat();
  return {
    isChanged: names.length > 0,
    hasOtherTypes: names.some((name) => name.endsWith('.d.ts')),
  };
}
