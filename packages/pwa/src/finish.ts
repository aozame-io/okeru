/** Finishes a folder of static files into an app that can be installed and opens without a network. */
/* oxlint-disable no-await-in-loop -- the order of the files decides the result, and reading them one by one is quick */
import { createHash } from 'node:crypto';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, extname, join, relative } from 'node:path';

import { addressFrom, tagsIn, withTags } from '../../core/src/app/head';
import { checkManifest } from '../../core/src/app/manifest';
import {
  type Base,
  buildId,
  type FileAddress,
  fileAddress,
  fileHash,
  type FilePath,
  filePath,
  INDEX,
  ROOT,
  WORKER,
} from '../../core/src/model/names';
import { makeApp } from './build/app';
import { calledIn, ownCode, receivingOf, rulesOf, START } from './build/extras';
import { mocksOf } from './build/mocks';
import type { BuildFile } from './build/model/buildFile';
import { type Needed, settingsOf } from './build/model/options';
import type { FinishOptions } from './build/options';
import { routesOf } from './build/routes';
import { smallWorkerSource, workerSource } from './build/workerSource';
import { BIG, type Build } from './shared/build';
import { startSource } from './shared/start';

export type { FinishOptions } from './build/options';

export type Finished = {
  files: number;
  bytes: number;
  id: string;
  /** The page shown without a network for an address that is not a file. */
  offline: string | undefined;
  warnings: string[];
};

/** What a host reads and does not serve, and what only a developer opens. */
const NEVER =
  /(?:^|\/)(?:\.|_headers$|_redirects$|_routes\.json$|_worker\.js|mockServiceWorker\.js$|404\.html$|500\.html$)|\.map$/u;
const MEGABYTE = 1024 * 1024;

const encoded = (path: string): string => path.split('/').map(encodeURIComponent).join('/');

/** The addresses a page is opened by: hosts serve about.html as /about, and about/index.html as /about/. */
function askedBy(path: FilePath): FileAddress[] | undefined {
  if (!path.endsWith('.html')) return undefined;
  if (path === INDEX) return ['./', './index.html'].map(fileAddress);
  const whole = `./${encoded(path)}`;
  if (path.endsWith('/index.html')) {
    const folder = whole.slice(0, -'/index.html'.length);
    return [`${folder}/`, folder, whole].map(fileAddress);
  }
  return [whole.slice(0, -'.html'.length), whole].map(fileAddress);
}

/** The address a file is fetched by. A page of a folder by the folder, which every host answers. */
const addressOf = (path: FilePath): FileAddress =>
  fileAddress(`./${encoded(path).replace(/(^|\/)index\.html$/u, '$1')}`);

/** The other manifest a page links, which the browser would take instead of the one that was checked. */
function otherManifest(
  page: string,
  path: FilePath,
  base: Base,
  manifestPath: FilePath,
): string | undefined {
  const href = tagsIn(page).find(({ rel }) => rel?.toLowerCase() === 'manifest')?.['href'];
  if (href === undefined) return undefined;
  const at = new URL(encoded(path), new URL(base, 'https://app.invalid'));
  const right = new URL(addressFrom(path, base, manifestPath), at);
  const linked = new URL(href, at);
  return linked.origin !== right.origin || linked.pathname === right.pathname ? undefined : href;
}

async function filesIn(folder: string): Promise<FilePath[]> {
  const found = await readdir(folder, { recursive: true, withFileTypes: true });
  return found
    .filter((entry) => entry.isFile())
    .map((entry) =>
      filePath(relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/')),
    );
}

/** The page for offline use, when nobody named one. */
function offlineIn(there: ReadonlySet<FilePath>): FilePath | undefined {
  const made = ['offline.html', '200.html'].map(filePath).find((name) => there.has(name));
  if (made !== undefined) return made;
  const pages = [...there].filter((path) => path.endsWith('.html') && !NEVER.test(path));
  return pages.length === 1 && pages[0] === INDEX ? pages[0] : undefined;
}

/** RegExp.escape() is not in every Node this runs on. */
const escaped = (text: string): string => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);

/** Finds the files a pattern such as '/*.wasm' is for. The slash at its start is the folder of the app. */
function patternOf(pattern: Needed): { pattern: Needed; fits: (path: FilePath) => boolean } {
  const parts = pattern.slice(1).split('*').map(escaped);
  const whole = new RegExp(`^${parts.join('.*')}$`, 'u');
  return { pattern, fits: (path) => whole.test(path) };
}

/**
 * A picture the icons were made of, or could have been, where the build copied it into the folder. Often it is large, and nobody but okeru
 * looks at it, so it is not brought to everyone. Where a file of the app names it, it is like any other.
 */
async function onlyForIcons(
  picture: string,
  files: readonly { name: FilePath; at: string }[],
): Promise<readonly FilePath[]> {
  const file = basename(picture);
  const same = files.filter(({ name }) => basename(name) === file);
  if (same.length === 0) return [];
  const source = await readFile(picture);
  const equal = await Promise.all(same.map(async ({ at }) => source.equals(await readFile(at))));
  const copies = same.filter((_, at) => equal[at] === true).map(({ name }) => name);
  if (copies.length === 0) return [];
  // Not the end of another name, such as apple-touch-icon.png
  const named = new RegExp(
    `(?<![\\w.-])(?:${[file, encodeURIComponent(file)].map(escaped).join('|')})`,
    'u',
  );
  // oxlint-disable-next-line no-restricted-syntax -- reads one file at a time, and stops at the first that names it
  for (const { at } of files.filter(({ name }) => TEXTS.test(name))) {
    if (named.test(await readFile(at, 'utf8'))) return [];
  }
  return copies;
}
/** The files in which an app names its pictures. */
const TEXTS = /\.(?:html|m?js|css|json|webmanifest|svg)$/u;

const COMPRESSED = ['.br', '.gz', '.zst'];

/** Writes a file, and drops the compressed copies made of what was there: a server would go on serving those. */
async function write(path: string, body: string | Uint8Array): Promise<void> {
  await writeFile(path, body);
  await Promise.all(COMPRESSED.map((ending) => rm(path + ending, { force: true })));
}

export async function finish(folder: string, options: FinishOptions = {}): Promise<Finished> {
  const { settings, notes } = settingsOf(options);
  const { base = ROOT, worker = WORKER, leaveOut = () => false } = settings;
  const all = await filesIn(folder);
  // Where two folders have the same file, the later one wins
  const others = await Promise.all(
    Object.entries(settings.also ?? {}).map(async ([address, other]) => {
      const inside = address.replaceAll(/^\/|\/$/gu, '');
      const paths = await filesIn(other);
      return paths.map(
        (path) =>
          [inside === '' ? path : filePath(`${inside}/${path}`), join(other, path)] as const,
      );
    }),
  );
  const elsewhere = new Map(others.flat());

  const there = new Set([...all, ...elsewhere.keys()]);
  const copy = (name: FilePath): boolean =>
    COMPRESSED.some(
      (ending) => name.endsWith(ending) && there.has(filePath(name.slice(0, -ending.length))),
    );

  const app = await makeApp(folder, settings);
  // oxlint-disable-next-line no-restricted-syntax -- each picture is drawn after the one before is written, so that few are in memory
  for (const [name, draw] of app.files) {
    await write(join(folder, name), draw());
    if (!all.includes(name)) all.push(name);
  }
  await Promise.all(app.old.map((name) => rm(join(folder, name), { force: true })));
  const now = new Set(all.filter((name) => !app.old.includes(name)));
  const warnings = [
    ...notes,
    ...app.notes,
    ...(await checkManifest(app.manifest, { folder, files: now, base })),
  ];
  const { rest, routes, check } = routesOf(settings, addressOf);
  const offline = rest ?? offlineIn(there);
  if (offline !== undefined && !there.has(offline)) {
    throw new Error(`okeru: the page for offline use, ${offline}, is not in ${folder}`);
  }

  const visited = (settings.visited ?? []).map((page) => {
    const { path, signedIn = false } = typeof page === 'string' ? { path: page } : page;
    return { path, signedIn };
  });
  const needs = (settings.needs ?? []).map(patternOf);
  const code = await ownCode(settings.addToWorker);
  const own = [...now].filter((name) => name !== worker);
  const sources = [...own.map((name) => join(folder, name)), ...elsewhere.values()];
  const [called, mocks] = await Promise.all([calledIn(sources), mocksOf(folder, all, sources)]);
  const started = called.startPwa;
  const { receiving, warnings: sharing } = receivingOf(app.manifest, called.onReceived);
  warnings.push(...mocks.warnings, ...sharing);
  const rules = {
    ...rulesOf(settings, there, addressOf),
    ...routes,
    ...(receiving === undefined ? {} : { received: receiving }),
  };
  if (!started) {
    if ([...now].some((name) => name.endsWith('.html') && !NEVER.test(name))) {
      await write(join(folder, START), mocks.front + startSource(worker, all));
      now.add(START);
    } else {
      warnings.push(
        'nothing in the folder calls startPwa(), without which nothing works offline. A hono server with okeru() of @okeru/pwa/hono needs no call',
      );
    }
  }

  const total = createHash('sha256').update(JSON.stringify(visited));
  const files: BuildFile[] = [];
  let size = 0;
  const kept = [...now, ...elsewhere.keys()]
    .filter(
      (name) =>
        name !== worker &&
        !copy(name) &&
        !NEVER.test(name) &&
        !app.atInstall.has(name) &&
        !leaveOut(name),
    )
    .toSorted();
  // Said here, since the app would only fail once there is no network
  const lacking = needs.find(({ fits }) => !kept.some(fits));
  if (lacking !== undefined) {
    throw new Error(`okeru: no file that is kept fits ${lacking.pattern}, which the app needs`);
  }
  check(kept);
  const atOf = (path: FilePath): string => elsewhere.get(path) ?? join(folder, path);
  const lying = kept.map((name) => ({ name, at: atOf(name) }));
  const spares = await Promise.all(app.pictures.map((picture) => onlyForIcons(picture, lying)));
  const spare = new Set(spares.flat());
  // oxlint-disable-next-line no-restricted-syntax -- the order of the files decides the hash, and only one is in memory at a time
  for (const path of kept) {
    let bytes: Uint8Array = await readFile(atOf(path));
    if (path.endsWith('.html') && !elsewhere.has(path)) {
      const page = new TextDecoder().decode(bytes);
      const other = otherManifest(page, path, base, app.manifestPath);
      if (other !== undefined) {
        warnings.push(`${path} links the manifest ${other}, but the app's is ${app.manifestPath}`);
      }
      const start = addressFrom(path, base, START);
      const more = started || page.includes(start) ? '' : `<script src="${start}" defer></script>`;
      const linked = withTags(page, app.tags(path, base), more);
      if (linked !== page) {
        bytes = new TextEncoder().encode(linked);
        await write(join(folder, path), bytes);
      }
    }
    const big = bytes.length > BIG;
    const later =
      (big || spare.has(path)) && !path.endsWith('.html') && !needs.some(({ fits }) => fits(path));
    if (later && !spare.has(path)) {
      warnings.push(
        `${path} is ${(bytes.length / MEGABYTE).toFixed(1)} MB. It is not brought to everyone, and is there without a network only once it was used. If the app does not work without it, add it to \`needs\`: '/*${extname(path)}'`,
      );
    }
    if (!later) size += bytes.length;
    const hash = fileHash(createHash('sha256').update(bytes).digest('hex').slice(0, 16));
    total.update(path).update(hash);
    const asked = askedBy(path);
    files.push({
      path: addressOf(path),
      hash,
      ...(asked === undefined ? {} : { asked }),
      ...(big ? { big } : {}),
      ...(later ? { later } : {}),
    });
  }
  const plain = visited.length === 0 && Object.keys(rules).length === 0;
  const source = plain ? smallWorkerSource : workerSource;
  const build: Build = {
    id: buildId(
      total
        .update(JSON.stringify(rules))
        .update(code + source)
        .digest('hex')
        .slice(0, 12),
    ),
    files,
    ...(offline === undefined ? {} : { offline: addressOf(offline) }),
    ...(visited.length === 0 ? {} : { visited }),
    ...rules,
  };
  const text = `${code}const BUILD = ${JSON.stringify(build)};\n${source}`;
  const written = [[worker, text] as const, ...mocks.files(text)];
  await Promise.all(written.map(([name, body]) => write(join(folder, name), body)));
  return {
    files: files.filter(({ later }) => later !== true).length,
    bytes: size,
    id: build.id,
    offline,
    warnings,
  };
}
