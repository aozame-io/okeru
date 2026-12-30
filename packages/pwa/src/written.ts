/** Writes the files of a module that is made while the app is built. Whoever reads one meanwhile gets all of the old or all of the new. */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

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
      await rename(`${path}.new`, path);
      return [name];
    }),
  );
  const names = changed.flat();
  return {
    isChanged: names.length > 0,
    hasOtherTypes: names.some((name) => name.endsWith('.d.ts')),
  };
}
