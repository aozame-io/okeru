/** What the web app does not say of itself in its folder: the same is taken as in `@okeru/pwa`, so that one picture is enough. */
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';

import { nameFor, pictureIn } from '../../pwa/src/app';
import { makeIcons } from '../../pwa/src/icons';
import { filePath } from '../../pwa/src/model/names';
import { read } from '../../pwa/src/model/read';
import { AppName, PagePath } from './model/names';

export type Made = {
  /** Where it lies in the page then. */
  readonly path: PagePath;
  readonly bytes: Uint8Array;
};

/** The title of the page, or the name in `package.json`. */
export async function nameOf(page: string, root: string): Promise<AppName | undefined> {
  return read(AppName, await nameFor(page, root));
}

/** The icon of the picture that is named, or else of the one that `@okeru/pwa` would take. */
export async function iconFor(
  page: string,
  { icon, root, background }: { icon?: string; root: string; background?: string },
): Promise<{ made?: Made; notes: readonly string[] }> {
  const names = await readdir(page);
  const there = new Set(names.map(filePath));
  const found =
    icon === undefined ? await pictureIn(there, page, root) : { path: resolve(root, icon) };
  if (found === undefined) return { notes: [] };
  const notes = found.note === undefined ? [] : [found.note];
  try {
    const { icons, files } = await makeIcons(found.path, {
      root,
      ...(background === undefined ? {} : { background }),
    });
    const largest = icons.find(
      ({ sizes, purpose }) => sizes === '512x512' && purpose === undefined,
    );
    const path = read(PagePath, largest?.src);
    const bytes = largest === undefined ? undefined : files.get(filePath(largest.src))?.();
    return path === undefined || bytes === undefined ? { notes } : { made: { path, bytes }, notes };
  } catch (error) {
    // Nobody has asked for that picture by name, and the app opens without an icon too
    if (icon !== undefined) throw error;
    return { notes: [...notes, error instanceof Error ? error.message : String(error)] };
  }
}
