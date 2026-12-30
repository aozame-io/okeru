/** What the project of an app says of it where nobody else does: its name, its version and the picture of its icon. */
import { readFile, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

import { type FilePath, filePath } from '../model/names';
import { PackageJson, PackageVersion, Table } from '../model/others';
import { jsonIn, read, readJson } from '../model/read';
import { drawingOf, unfit } from '../picture/drawing';
import { ENDINGS } from '../picture/kinds';

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
};

export async function textOf(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

export function parsed(text: string, path: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = jsonIn(text);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(`okeru: ${path} is not valid JSON: ${why}`, { cause: error });
  }
  const all = read(Table, value);
  if (all === undefined) throw new Error(`okeru: ${path} has to hold an object`);
  return all;
}

async function titleIn(folder: string): Promise<string | undefined> {
  const page = await textOf(join(folder, 'index.html'));
  const title = /<title\b[^>]*>([^<]*)<\/title>/iu
    .exec(page ?? '')?.[1]
    ?.replaceAll(/&(amp|lt|gt|quot|#39);/gu, (all, name: string) => ENTITIES[name] ?? all)
    .trim();
  return title === '' ? undefined : title;
}

/** A name for an app that has said none. */
export async function nameFor(folder: string, root: string): Promise<string | undefined> {
  const title = (await titleIn(folder)) ?? (await titleIn(root));
  if (title !== undefined) return title;
  const text = await textOf(join(root, 'package.json'));
  if (text === undefined) return undefined;
  return read(PackageJson, parsed(text, 'package.json'))?.name ?? undefined;
}

/** Where files that are served as they are lie in a project. Not every build copies them. SvelteKit says static. */
const ASSETS = ['public', 'static'];
/** Said at each build that takes the picture from where it was before 0.1.0, which goes on working. */
const moved = (name: FilePath): string =>
  `the icons are made of ${name} beside package.json. Its place is now the folder of files that are served as they are (public, or static in SvelteKit). Move it there, or name it as \`icon\``;

const NAMES = ENDINGS.map((ending) => filePath(`icon.${ending}`));
/** Those that were looked for beside package.json, in their order. */
const OLD = ['icon.png', 'icon.svg'].map(filePath);

async function thoseThere(paths: readonly string[]): Promise<string[]> {
  const found = await Promise.all(
    paths.map(async (path) => {
      const [file] = await Promise.allSettled([stat(path)]);
      return file.status === 'fulfilled' && file.value.isFile();
    }),
  );
  return paths.filter((_, at) => found[at] === true);
}

/** The pictures that icons may be made of, where nobody said which: those in the built folder, and those that builds copy into it. */
export async function picturesIn(folder: string, root: string): Promise<string[]> {
  const places = [folder, ...ASSETS.map((assets) => join(root, assets))];
  const found = await thoseThere(places.flatMap((place) => NAMES.map((name) => join(place, name))));
  // A copy of one is not another one
  return found.filter(
    (path, at) => found.findIndex((one) => basename(one) === basename(path)) === at,
  );
}

type Found = { path: string; notes: string[] };
/** The finest one: an SVG, which is sharp in every size, or else the largest. */
async function finestOf(paths: readonly string[], root: string): Promise<Found | undefined> {
  const [first] = paths;
  // With one there is nothing to choose, and whoever makes icons of it says what is wrong with it
  if (first === undefined || paths.length === 1) {
    return first === undefined ? undefined : { path: first, notes: [] };
  }
  const looked = await Promise.all(
    paths.map(async (path) => {
      try {
        const drawing = await drawingOf(path, root);
        const wrong = unfit(drawing);
        return wrong === undefined
          ? { path, sharpTo: drawing.sharpTo }
          : { path, wrong: `${path} is not taken for the icons. It ${wrong}` };
      } catch (error) {
        return { path, wrong: error instanceof Error ? error.message : String(error) };
      }
    }),
  );
  const [finest] = looked
    .flatMap(({ path, sharpTo }) => (sharpTo === undefined ? [] : [{ path, sharpTo }]))
    .toSorted((one, other) => (one.sharpTo === other.sharpTo ? 0 : other.sharpTo - one.sharpTo));
  if (finest === undefined) return { path: first, notes: [] };
  const others = paths.filter((path) => path !== finest.path).map((path) => basename(path));
  return {
    path: finest.path,
    notes: [
      ...looked.flatMap(({ wrong }) => wrong ?? []),
      `the icons are made of ${basename(finest.path)}, the finest picture, and not of ${others.join(', ')}. Name another one as \`icon\` to change it`,
    ],
  };
}

/**
 * The picture to make icons of, where nobody said which. One beside package.json comes first, since it did before the
 * others were looked at, and another picture would change the icon of an app that people have.
 */
export async function pictureIn(folder: string, root: string): Promise<Found | undefined> {
  const beside = resolve(root) === resolve(folder) ? [] : OLD;
  const [old] = await thoseThere(beside.map((name) => join(root, name)));
  if (old !== undefined) return { path: old, notes: [moved(filePath(basename(old)))] };
  return finestOf(await picturesIn(folder, root), root);
}

export async function versionIn(folder: string): Promise<string | undefined> {
  const text = await readFile(join(folder, 'package.json'), 'utf8').catch(() => '');
  return readJson(PackageVersion, text)?.version;
}
