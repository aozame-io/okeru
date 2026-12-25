/** The manifest, the icons and the head of the pages, worked out from what there is. Writes nothing. */
/* oxlint-disable no-await-in-loop -- there are two files to look at, and seldom any */
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { addressFrom, type Tag } from './head';
import { FAVICON, MADE, makeIcons, TOUCH_ICON, type Splash } from './icons';
import { listOf, type Manifest } from './manifest';
import { isOurs } from './png';

export type AppOptions = {
  /**
   * The web app manifest. Left out, the one in the folder is used. Without one, the name is the title of index.html or
   * the name in package.json.
   */
  manifest?: Manifest;
  /**
   * The picture every icon is made of: a square PNG of 512x512 or more, or another kind where sharp is installed. Left
   * out, `icon.png` or `icon.svg` is taken when the manifest has no icons.
   */
  icon?: string;
  /** Makes the screens iPhones and iPads show while the app opens. Every page gets a link for each. */
  splash?: boolean | Splash;
  /** The folder of the project, where `icon` and package.json are. */
  root?: string;
};

export type App = {
  manifest: Manifest;
  manifestPath: string;
  /** What is written into the folder, drawn when it is asked for. */
  files: Map<string, () => string | Uint8Array>;
  /** Of those, what only a phone asks for, and only while it installs the app. */
  atInstall: Set<string>;
  /** Icons in the folder that a build before made of another picture. */
  old: string[];
  /** What goes into the head of a page, by its path in the folder. */
  tags: (page: string, base: string) => Tag[];
  notes: string[];
};

const MANIFESTS = ['manifest.webmanifest', 'manifest.json', 'site.webmanifest'];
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
    // Some editors put a mark in front that JSON does not allow
    value = JSON.parse(text.replace(/^\uFEFF/u, ''));
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(`okeru: ${path} is not valid JSON: ${why}`, { cause: error });
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`okeru: ${path} has to hold an object`);
  }
  return { ...value };
}

/** A name for an app that has said none. */
async function nameFor(folder: string, root: string): Promise<string | undefined> {
  const page =
    (await textOf(join(folder, 'index.html'))) ?? (await textOf(join(root, 'index.html')));
  const title = /<title\b[^>]*>([^<]*)<\/title>/iu
    .exec(page ?? '')?.[1]
    ?.replaceAll(/&(amp|lt|gt|quot|#39);/gu, (all, name: string) => ENTITIES[name] ?? all)
    .trim();
  if (title !== undefined && title !== '') return title;
  const text = await textOf(join(root, 'package.json'));
  const name = text === undefined ? undefined : parsed(text, 'package.json')['name'];
  return typeof name === 'string' && name !== '' ? name : undefined;
}

/** The picture to make icons of, where nobody said which. */
function pictureIn(
  there: ReadonlySet<string>,
  folder: string,
  root: string,
): Promise<string | undefined> {
  const names = ['icon.png', 'icon.svg'];
  const places = [
    ...names.map((name) => join(root, name)),
    ...names.filter((name) => there.has(name)).map((name) => join(folder, name)),
  ];
  return places.reduce<Promise<string | undefined>>(async (before, path) => {
    const found = await before;
    return found ?? ((await textOf(path)) === undefined ? undefined : path);
  }, Promise.resolve(undefined));
}

const meta = (name: string, content: string | undefined): Tag[] =>
  content === undefined ? [] : [{ tag: 'meta', attributes: { name, content } }];

export async function makeApp(folder: string, options: AppOptions): Promise<App> {
  const there = new Set(await readdir(folder).catch(() => []));
  const root = options.root ?? process.cwd();
  const notes: string[] = [];
  const found = MANIFESTS.find((name) => there.has(name));
  const manifestPath = found ?? 'manifest.webmanifest';
  const text = found === undefined ? undefined : await textOf(join(folder, found));
  const said: Manifest = options.manifest ?? (text === undefined ? {} : parsed(text, manifestPath));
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
  let screens: { path: string; media: string }[] = [];
  const theirs = listOf(manifest.icons).filter(({ src }) => !MADE.test(src));
  const splash =
    options.splash === true ? {} : options.splash === false ? undefined : options.splash;
  const picture =
    options.icon === undefined
      ? theirs.length === 0 || splash !== undefined
        ? await pictureIn(there, folder, root)
        : undefined
      : resolve(root, options.icon);
  if (picture !== undefined) {
    const made = await makeIcons(picture, {
      root,
      ...(manifest.background_color === undefined ? {} : { background: manifest.background_color }),
      ...(splash === undefined ? {} : { splash }),
    });
    const purposes = new Set(theirs.flatMap(({ purpose }) => (purpose ?? 'any').split(/\s+/u)));
    const added = made.icons.filter(({ purpose }) => !purposes.has(purpose ?? 'any'));
    manifest.icons = [...theirs, ...added];
    const unused = new Set(
      made.icons.filter((icon) => !added.includes(icon)).map(({ src }) => src),
    );
    ({ screens } = made);
    // oxlint-disable-next-line no-restricted-syntax -- the pictures are looked at one after another, and most are left out early
    for (const [name, draw] of made.files) {
      const fixed = name === TOUCH_ICON || name === FAVICON;
      const kept = fixed && there.has(name) && !isOurs(await readFile(join(folder, name)));
      if (kept || unused.has(name)) continue;
      files.set(name, draw);
      if (name !== FAVICON && !name.startsWith('icon-192.')) atInstall.add(name);
    }
  } else if (splash !== undefined) {
    throw new Error(
      'okeru: `splash` needs a picture. Name it as `icon`, or put an icon.png beside package.json',
    );
  }
  const body = `${JSON.stringify(manifest, null, 2)}\n`;
  if (
    JSON.stringify(manifest) !==
    JSON.stringify(text === undefined ? undefined : parsed(text, manifestPath))
  ) {
    files.set(manifestPath, () => body);
  }

  const has = (name: string): boolean => there.has(name) || files.has(name);
  const tags: App['tags'] = (page, base) => {
    const link = (rel: string, path: string, more: Record<string, string> = {}): Tag => ({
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
  return { manifest, manifestPath, files, atInstall, old, tags, notes };
}
