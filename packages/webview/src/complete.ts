/** What the web app does not say of itself in its folder: the same is taken as in `@okeru/pwa`, so that one picture is enough. */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { nameFor, pictureIn, picturesIn } from '../../pwa/src/app';
import type { Drawing } from '../../pwa/src/drawing';
import { isMadeOf, makeIcons } from '../../pwa/src/icons';
import { filePath } from '../../pwa/src/model/names';
import { read } from '../../pwa/src/model/read';
import { AppName, PagePath } from './model/names';

type Made = {
  /** Where it lies in the page then. */
  readonly path: PagePath;
  readonly bytes: Uint8Array;
};

/** The title of the page, or the name in `package.json`. */
export async function nameOf(page: string, root: string): Promise<AppName | undefined> {
  return read(AppName, await nameFor(page, root));
}

type Icon = { made?: Made; drawing?: Drawing; notes: readonly string[] };
/** The icon of one picture. */
async function iconOfPicture(
  path: string,
  { root, background }: { root: string; background?: string },
): Promise<Icon> {
  const { icons, files, drawing } = await makeIcons(path, {
    root,
    ...(background === undefined ? {} : { background }),
  });
  const largest = icons.find(({ sizes, purpose }) => sizes === '512x512' && purpose === undefined);
  const place = read(PagePath, largest?.src);
  const bytes = largest === undefined ? undefined : files.get(filePath(largest.src))?.();
  return place === undefined || bytes === undefined
    ? { notes: [] }
    : { made: { path: place, bytes }, drawing, notes: [] };
}

/** Nobody has asked for that picture by name, and the app opens without an icon too. */
export async function iconIfGood(
  path: string,
  how: Parameters<typeof iconOfPicture>[1],
): Promise<Icon> {
  try {
    return await iconOfPicture(path, how);
  } catch (error) {
    return { notes: [error instanceof Error ? error.message : String(error)] };
  }
}

/** The icon of the picture that is named, or else of the one that `@okeru/pwa` would take. */
export async function iconFor(
  page: string,
  { icon, ...how }: { icon?: string; root: string; background?: string },
): Promise<Icon> {
  if (icon !== undefined) return iconOfPicture(resolve(how.root, icon), how);
  const found = await pictureIn(page, how.root);
  if (found === undefined) return { notes: [] };
  const made = await iconIfGood(found.path, how);
  return { ...made, notes: [...found.notes, ...made.notes] };
}

/** The picture that okeru made an icon of, where it is still there. It is finer than the icon. */
export async function sourceOf(
  icon: PagePath,
  page: string,
  root: string,
): Promise<string | undefined> {
  const paths = await picturesIn(page, root);
  const sources = await Promise.all(paths.map((path) => readFile(path)));
  return paths.find((_, at) => isMadeOf(icon, sources[at] ?? new Uint8Array()));
}
