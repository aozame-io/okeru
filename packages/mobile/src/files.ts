/** Puts the web app and what goes with it into a project. */
import { cp, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

import { onlyTags } from '../../core/src/app/head';
import { DiskPath } from '../../core/src/model/names';
import { read } from '../../core/src/model/read';
import { ALLOWABLE, TYPES } from './about';
import type { App } from './app';

/** What this package has beside its code: `page.js` and `native/`. */
export const OWN = import.meta.dirname;

/** What a server sends in the place of a file, when a build made it. In an app there is no server, and they only take room. */
const PACKED = /\.(?:br|gz|zst)$/u;

/** All files in the folder, as paths in it. */
async function filesIn(folder: string): Promise<DiskPath[]> {
  const all = await readdir(folder, { recursive: true, withFileTypes: true });
  return all.flatMap((one) => {
    const path = read(DiskPath, relative(folder, join(one.parentPath, one.name)));
    return one.isFile() && path !== undefined ? [path] : [];
  });
}

/** Copies the web app. Gives the paths of its pages. */
export async function layPage(page: string, into: string): Promise<string[]> {
  const files = await filesIn(page);
  const all = new Set<string>(files);
  const left = new Set(
    files
      .filter((path) => PACKED.test(path) && all.has(path.replace(PACKED, '')))
      .map((path) => join(page, path)),
  );
  await cp(page, into, { recursive: true, filter: (from) => !left.has(from) });
  return files.filter((path) => /\.html?$/iu.test(path)).map((path) => join(into, path));
}

/** What the app reads when it starts. */
export const layAbout = (path: string, { allow }: Pick<App, 'allow'>): Promise<void> =>
  writeFile(
    path,
    JSON.stringify({ allow: ALLOWABLE.filter((name) => name in allow), types: TYPES }),
  );

/** Puts the script before all others of the page. A page that has no head begins with it. */
export const withScript = (html: string): string => {
  const script = '<script src="/~okeru/page.js"></script>';
  const [start = ''] = /^(?:\uFEFF|\s|<!--.*?-->)*(?:<!doctype[^>]*>)?/isu.exec(html) ?? [];
  const head = /<head(?:\s[^>]*)?>/iu.exec(onlyTags(html));
  const at = head === null ? start.length : head.index + head[0].length;
  return `${html.slice(0, at)}${script}${html.slice(at)}`;
};
export async function addScript(path: string): Promise<void> {
  await writeFile(path, withScript(await readFile(path, 'utf8')));
}
