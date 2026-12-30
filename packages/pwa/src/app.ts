/** The manifest, the icons and the head of the pages, worked out from what there is. Writes nothing. */
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

import { drawingOf, unfit } from './drawing';
import { ENDINGS } from './drawing/kinds';
import { addressFrom, type Tag } from './head';
import { FAVICON, MADE, makeIcons, TOUCH_ICON } from './icons';
import type { Manifest } from './manifest';
import { manifestFrom } from './model/manifest';
import { type Base, type FilePath, filePath } from './model/names';
import type { Settings } from './model/options';
import { PackageJson, Table } from './model/others';
import { jsonIn, read } from './model/read';
import { isOurs } from './png';

export type App = {
  manifest: Manifest;
  manifestPath: FilePath;
  /** What is written into the folder, drawn when it is asked for. */
  files: Map<FilePath, () => string | Uint8Array>;
  /** Of those, what only a phone asks for, and only while it installs the app. */
  atInstall: Set<FilePath>;
  /** The picture the icons are made of, where they are made, and those that it was chosen from. */
  pictures: readonly string[];
  /** Icons in the folder that a build before made of another picture. */
  old: FilePath[];
  /** What goes into the head of a page, by its path in the folder. */
  tags: (page: FilePath, base: Base) => Tag[];
  notes: string[];
};

const MANIFEST = filePath('manifest.webmanifest');
const MANIFESTS = [MANIFEST, filePath('manifest.json'), filePath('site.webmanifest')];
/** What the files made here are served as. */
export const TYPES: Readonly<Record<string, string>> = {
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};
const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
};

async function textOf(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

function parsed(text: string, path: string): Record<string, unknown> {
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

const meta = (name: string, content: string | undefined): Tag[] =>
  content === undefined ? [] : [{ tag: 'meta', attributes: { name, content } }];

export async function makeApp(
  folder: string,
  options: Pick<Settings, 'manifest' | 'icon' | 'splash' | 'root'>,
): Promise<App> {
  const names = await readdir(folder).catch((): string[] => []);
  const there = new Set(names.map(filePath));
  const root = options.root ?? process.cwd();
  const notes: string[] = [];
  const found = MANIFESTS.find((name) => there.has(name));
  const manifestPath = found ?? MANIFEST;
  const text = found === undefined ? undefined : await textOf(join(folder, found));
  const written = text === undefined ? undefined : parsed(text, manifestPath);
  const { manifest: said = {}, notes: wrong } = manifestFrom(options.manifest ?? written ?? {});
  notes.push(...wrong);
  // The least a phone wants to know, for those who did not say it
  const manifest: Manifest = { start_url: './', display: 'standalone', ...said };
  if (manifest.name === undefined && manifest.short_name === undefined) {
    const name = await nameFor(folder, root);
    if (name !== undefined) {
      manifest.name = name;
      notes.push(`the app is called "${name}". Say another \`name\` in the manifest to change it`);
    }
  }

  const files: App['files'] = new Map();
  const atInstall: App['atInstall'] = new Set();
  let screens: { path: FilePath; media: string }[] = [];
  const theirs = (manifest.icons ?? []).filter(({ src }) => !MADE.test(src));
  const splash =
    options.splash === true ? {} : options.splash === false ? undefined : options.splash;
  const { path: picture, notes: chosen = [] } =
    options.icon === undefined
      ? ((theirs.length === 0 || splash !== undefined
          ? await pictureIn(folder, root)
          : undefined) ?? {})
      : { path: resolve(root, options.icon), notes: [] };
  notes.push(...chosen);
  if (picture !== undefined) {
    const made = await makeIcons(picture, {
      root,
      ...(manifest.background_color === undefined ? {} : { background: manifest.background_color }),
      ...(splash === undefined
        ? {}
        : { splash: splash.dark === undefined ? {} : { dark: splash.dark } }),
    });
    const purposes = new Set(theirs.flatMap(({ purpose }) => (purpose ?? 'any').split(/\s+/u)));
    const added = made.icons.filter(({ purpose }) => !purposes.has(purpose ?? 'any'));
    manifest.icons = [...theirs, ...added];
    const unused = new Set(
      made.icons.filter((icon) => !added.includes(icon)).map(({ src }) => src),
    );
    ({ screens } = made);
    // Under these names the app may have its own pictures, which stay
    const own = await Promise.all(
      [TOUCH_ICON, FAVICON].map(
        async (name) => there.has(name) && !isOurs(await readFile(join(folder, name))) && name,
      ),
    );
    made.files.forEach((draw, name) => {
      if (own.includes(name) || unused.has(name)) return;
      files.set(name, draw);
      if (name !== FAVICON && !name.startsWith('icon-192.')) atInstall.add(name);
    });
  } else if (splash !== undefined) {
    throw new Error(
      'okeru: `splash` needs a picture. Name it as `icon`, or put an icon.svg or icon.png into public (static in SvelteKit)',
    );
  }
  const body = `${JSON.stringify(manifest, null, 2)}\n`;
  if (JSON.stringify(manifest) !== JSON.stringify(written)) {
    files.set(manifestPath, () => body);
  }

  const has = (name: FilePath): boolean => there.has(name) || files.has(name);
  const tags: App['tags'] = (page, base) => {
    const link = (rel: string, path: FilePath, more: Record<string, string> = {}): Tag => ({
      tag: 'link',
      attributes: { rel, href: addressFrom(page, base, path), ...more },
    });
    return [
      // The manifest is asked for without cookies otherwise, and is refused where the site is behind a login
      link(
        'manifest',
        manifestPath,
        /^[a-z]+:/iu.test(base) ? {} : { crossorigin: 'use-credentials' },
      ),
      ...(files.has(FAVICON) ? [link('icon', FAVICON, { sizes: '48x48' })] : []),
      ...(has(TOUCH_ICON) ? [link('apple-touch-icon', TOUCH_ICON)] : []),
      ...meta('theme-color', manifest.theme_color),
      ...meta('apple-mobile-web-app-title', manifest.short_name ?? manifest.name),
      ...(screens.length === 0
        ? []
        : [
            ...meta('mobile-web-app-capable', 'yes'),
            ...meta('apple-mobile-web-app-capable', 'yes'),
          ]),
      ...screens.map(({ path, media }) => link('apple-touch-startup-image', path, { media })),
    ];
  };
  const old = [...there].filter((name) => MADE.test(name) && !files.has(name));
  return {
    manifest,
    manifestPath,
    files,
    atInstall,
    pictures:
      picture === undefined ? [] : [...new Set([picture, ...(await picturesIn(folder, root))])],
    old,
    tags,
    notes,
  };
}
