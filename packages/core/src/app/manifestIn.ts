/** What an app says of itself in its web app manifest already, of which only what is right is used. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { said } from '../configFile';
import { exists } from '../folder';
import {
  type Kind,
  type Names,
  type Links,
  type Shortcut,
  AppName,
  FileEnding,
  Language,
  LinkScheme,
  MediaType,
  PagePath,
  Place,
  PageAddress,
} from '../model/app';
import { manifestFrom } from '../model/manifest';
import { checked, type Checked, jsonIn, read } from '../model/read';
import type { Drawing } from '../picture/drawing';
import { ENDINGS } from '../picture/kinds';
import { iconFor, iconIfGood, nameOf, sourceOf } from './complete';
import type { Manifest } from './manifest';

type Said = {
  readonly name: AppName;
  /** Where there is little room. */
  readonly short: AppName;
  /** Both in other languages. */
  readonly names: Names;
  readonly shorts: Names;
  readonly background: string | undefined;
  /** Where the system is dark. */
  readonly backgroundDark: string | undefined;
  readonly lang: string | undefined;
  readonly orientation: Manifest['orientation'];
  readonly kinds: readonly Kind[];
  readonly links: readonly Links[];
  readonly reuses: boolean;
  readonly shortcuts: readonly Shortcut[];
  /** Whether the page wants to paint the title bar itself. */
  readonly overlay: boolean;
  /** The path of the picture, which is a PNG. */
  readonly icon: PagePath | undefined;
  /** Where no picture was in the page: the one that was made, which has to be put there. */
  readonly made: Uint8Array | undefined;
  /** What that one was made of, for the other sizes. */
  readonly drawing: Drawing | undefined;
  /** What was left out. */
  readonly notes: readonly string[];
};

function jsonOf(text: string, name: string): unknown {
  try {
    return jsonIn(text);
  } catch (error) {
    throw new Error(`${name} is not JSON`, { cause: error });
  }
}

const PICTURE = new RegExp(`\\.(?:${ENDINGS.join('|')})$`, 'iu');
/** The pictures that the icon can be made of, by their paths. One that the system cuts to a form has too much room around it. */
export const picturesOf = ({ icons = [] }: Manifest): readonly PagePath[] =>
  icons
    .filter(({ purpose = 'any' }) => purpose.split(' ').includes('any'))
    .flatMap(({ src, sizes = '' }) => {
      const path = read(PagePath, decodeURIComponent(src).replace(/^(?:\.?\/)+/u, ''));
      if (path === undefined || !PICTURE.test(path)) return [];
      const widths = sizes.split(' ').map((size) => Number.parseInt(size, 10) || 0);
      return [{ path, width: path.endsWith('.svg') ? Infinity : Math.max(...widths) }];
    })
    .toSorted((one, other) => (one.width === other.width ? 0 : other.width - one.width))
    .map(({ path }) => path);

type Icon = Awaited<ReturnType<typeof iconFor>> & { readonly path?: PagePath | undefined };
/** The finest icon that the manifest names, or else the picture that `@okeru/pwa` would take. */
async function iconIn(
  page: string,
  manifest: Manifest,
  { icon, root }: Pick<Told, 'icon' | 'root'>,
): Promise<Icon> {
  const how = { root, ...said({ background: manifest.background_color }) };
  if (icon !== undefined) return iconFor(page, { ...how, icon });
  const all = picturesOf(manifest);
  const found = await Promise.all(all.map((path) => exists(join(page, path))));
  const [finest, ...others] = all.filter((_, at) => found[at] === true);
  if (finest === undefined) return iconFor(page, how);
  const png = [finest, ...others].find((path) => path.endsWith('.png'));
  const source = finest === png ? await sourceOf(finest, page, root) : join(page, finest);
  if (source === undefined) return { path: finest, notes: [] };
  const made = await iconIfGood(source, how);
  return made.made === undefined ? { ...made, path: png } : made;
}

/** What is right, in a list of its own. */
type Right = <Value>(found: Checked<Value>, part: string) => readonly Value[];
const rightIn =
  (notes: string[]): Right =>
  (found, part) => {
    if ('value' in found) return [found.value];
    notes.push(`a part of \`${part}\` in the manifest is left out: ${found.wrong}`);
    return [];
  };

const SITE = 'https://app.invalid';
/** Where a page of the app is, whichever way its maker has written that. */
function placeOf(address: string): Checked<Place> {
  const { origin, pathname, search, hash } = new URL(address, SITE);
  if (origin !== SITE) return { wrong: `${address} is on another site` };
  return checked(Place, `${pathname}${search}${hash}`);
}

function kindsOf({ file_handlers: handlers = [] }: Manifest, right: Right): Kind[] {
  const part = 'file_handlers';
  return handlers.flatMap(({ action, accept }) =>
    right(placeOf(action), part).flatMap((page) =>
      Object.entries(accept).flatMap(([name, written]) => {
        const endings = [written]
          .flat()
          .flatMap((ending) => right(checked(FileEnding, ending.replace(/^\./u, '')), part));
        return right(checked(MediaType, name), part).map((type) =>
          page === '/' ? { type, endings } : { type, endings, page },
        );
      }),
    ),
  );
}

function linksOf({ protocol_handlers: handlers = [] }: Manifest, right: Right): Links[] {
  const part = 'protocol_handlers';
  return handlers.flatMap(({ protocol, url }) => {
    const page: Checked<Place> = url.includes('%s')
      ? placeOf(url)
      : { wrong: `${url} has no %s, where the link goes` };
    const scheme = checked(LinkScheme, protocol.toLowerCase());
    return right(scheme, part).flatMap((name) =>
      right(page, part).map((place) => ({ scheme: name, page: place })),
    );
  });
}

/** The first way that okeru knows counts, as in a browser. */
function reusesIn({ launch_handler: handler }: Manifest, notes: string[]): boolean {
  const modes = [handler?.client_mode ?? []].flat();
  const mode = modes.find((one) => ['auto', 'focus-existing', 'navigate-new'].includes(one));
  if (mode === undefined && modes.length > 0)
    notes.push(
      `\`client_mode\` in the manifest is ${modes.join(', ')}, which a window does not know. It knows focus-existing, and otherwise opens another window`,
    );
  return mode === 'focus-existing';
}

const ROOT = 'http://app.localhost/';
/** From the root of the app, as in `/new`, where it is a page of the app. */
export function pageOf(url: string): string {
  const full = URL.parse(url, ROOT);
  return full?.href.startsWith(ROOT) === true ? full.href.slice(ROOT.length - 1) : url;
}
/** An empty one is as good as none. */
const namesIn = (all: Manifest['name_localized'] = {}): Names =>
  Object.fromEntries(
    Object.entries(all).flatMap(([written, one]) => {
      const language = read(Language, written);
      const name = read(AppName, typeof one === 'string' ? one : one.value);
      return language === undefined || name === undefined || name.trim() === ''
        ? []
        : [[language, name] as const];
    }),
  );
function shortcutsOf({ shortcuts = [] }: Manifest, notes: string[]): Shortcut[] {
  return shortcuts.flatMap(({ name: called, name_localized: localized, url }) => {
    const name = read(AppName, called);
    const found = checked(PageAddress, pageOf(url));
    const names = namesIn(localized);
    const other = Object.keys(names).length === 0 ? {} : { names };
    if (name !== undefined && 'value' in found) return [{ name, ...other, url: found.value }];
    notes.push(
      `a part of \`shortcuts\` in the manifest is left out: ${'wrong' in found ? found.wrong : 'it has no name'}`,
    );
    return [];
  });
}

type Told = {
  /** Goes before the one in the page. */
  readonly manifest?: Manifest | undefined;
  /** The picture that the icon is made of. */
  readonly icon?: string | undefined;
  /** The folder with package.json. */
  readonly root: string;
};
async function writtenIn(page: string): Promise<unknown> {
  const names = ['manifest.webmanifest', 'manifest.json'];
  const found = await Promise.all(names.map((name) => exists(join(page, name))));
  const file = names.find((_, at) => found[at] === true);
  return file === undefined ? {} : jsonOf(await readFile(join(page, file), 'utf8'), file);
}

/** The language that the app itself says it is in. */
export async function langIn(page: string): Promise<Language | undefined> {
  const { manifest } = manifestFrom(await writtenIn(page));
  return read(Language, manifest?.lang);
}

export async function manifestIn(
  page: string,
  { manifest: told, icon, root }: Told,
): Promise<Said> {
  if (!(await exists(join(page, 'index.html')))) throw new Error(`${page} has no index.html`);
  const { manifest = {}, notes } = manifestFrom(told ?? (await writtenIn(page)));
  const short = read(AppName, manifest.short_name);
  const name = read(AppName, manifest.name) ?? short ?? (await nameOf(page, root));
  if (name === undefined)
    throw new Error(
      'the app has no name. Write a <title> into index.html, or a `name` into the manifest',
    );
  if (manifest.name === undefined && short === undefined)
    notes.push(
      `the app is called "${name}". To change it, write another <title>, or \`name\` in the manifest`,
    );
  const background = manifest.background_color;
  const [names, shorts] = [
    namesIn(manifest.name_localized),
    namesIn(manifest.short_name_localized),
  ];
  if (manifest.lang === undefined && Object.keys({ ...names, ...shorts }).length > 0)
    notes.push(
      'the manifest has names in many languages and does not say which one `name` is in. Write it as `lang`, such as "en"',
    );
  const { made, drawing, path, notes: more } = await iconIn(page, manifest, { icon, root });
  notes.push(...more);
  return {
    name,
    short: short ?? name,
    // A whole name in the right language says more than a short one in another
    names: { ...shorts, ...names },
    shorts: { ...names, ...shorts },
    background,
    backgroundDark: manifest.color_scheme_dark?.background_color,
    lang: manifest.lang,
    orientation: manifest.orientation,
    kinds: kindsOf(manifest, rightIn(notes)),
    links: linksOf(manifest, rightIn(notes)),
    reuses: reusesIn(manifest, notes),
    shortcuts: shortcutsOf(manifest, notes),
    overlay:
      manifest.display_override?.find((one) => one !== 'tabbed') === 'window-controls-overlay',
    icon: made?.path ?? path,
    made: made?.bytes,
    drawing,
    notes,
  };
}
