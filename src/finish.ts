/** Finishes a folder of static files into an app that can be installed and opens without a network. */
/* oxlint-disable no-await-in-loop -- the order of the files decides the result, and reading them one by one is quick */
import { createHash } from 'node:crypto';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';

import { makeApp, type AppOptions } from './app';
import { BIG, type Build } from './build';
import { calledIn, type Extras, ownCode, receivingOf, rulesOf, START, startSource } from './extras';
import { addressFrom, tagsIn, withTags } from './head';
import { checkManifest } from './manifest';
import { workerSource } from './workerSource';

export type FinishOptions = AppOptions &
  Extras & {
    /** The address the folder is served at. */
    base?: string;
    /**
     * The page shown without a network for an address that is not a file. Left out, it is offline.html, 200.html, or
     * index.html where that is the only page, as in a single-page app.
     */
    offline?: string;
    /**
     * Files the app does not work without, such as '/*.wasm', where `*` stands for anything. They are there without a
     * network from the first visit on, also when they are bigger than 5 MB. Bigger ones are otherwise kept once used.
     */
    needs?: readonly string[];
    /** Says which files are left out of what is kept for use without a network. */
    leaveOut?: (path: string) => boolean;
    /**
     * Other folders whose files are served too, by the address they are served at: a Next.js server serves
     * `.next/static` at `_next/static`, beside `public`.
     */
    also?: Readonly<Record<string, string>>;
    /**
     * Pages your server makes that open again without a network once they were seen, such as '/articles/*'. Of a page
     * the server marks as private, a copy stays on the device only with `signedIn`: call forget() of startPwa() when
     * the person signs out.
     */
    visited?: readonly (string | { path: string; signedIn?: boolean })[];
    /** The name of the service worker in the folder. */
    worker?: string;
  };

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
  /(?:^|\/)(?:\.|_headers$|_redirects$|_routes\.json$|_worker\.js|404\.html$|500\.html$)|\.map$/u;
const MEGABYTE = 1024 * 1024;

const encoded = (path: string): string => path.split('/').map(encodeURIComponent).join('/');

/** The addresses a page is opened by: hosts serve about.html as /about, and about/index.html as /about/. */
function askedBy(path: string): string[] | undefined {
  if (!path.endsWith('.html')) return undefined;
  if (path === 'index.html') return ['./', './index.html'];
  const whole = `./${encoded(path)}`;
  if (path.endsWith('/index.html')) {
    const folder = whole.slice(0, -'/index.html'.length);
    return [`${folder}/`, folder, whole];
  }
  return [whole.slice(0, -'.html'.length), whole];
}

/** The address a file is fetched by. A page of a folder by the folder, which every host answers. */
const addressOf = (path: string): string =>
  `./${encoded(path).replace(/(^|\/)index\.html$/u, '$1')}`;

/** The other manifest a page links, which the browser would take instead of the one that was checked. */
function otherManifest(
  page: string,
  path: string,
  base: string,
  manifestPath: string,
): string | undefined {
  const href = tagsIn(page).find(({ rel }) => rel?.toLowerCase() === 'manifest')?.['href'];
  if (href === undefined) return undefined;
  const at = new URL(encoded(path), new URL(base, 'https://app.invalid'));
  const right = new URL(addressFrom(path, base, manifestPath), at);
  const linked = new URL(href, at);
  return linked.origin !== right.origin || linked.pathname === right.pathname ? undefined : href;
}

async function filesIn(folder: string): Promise<string[]> {
  const found = await readdir(folder, { recursive: true, withFileTypes: true });
  return found
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
}

/** The page for offline use, when nobody named one. */
function offlineIn(there: ReadonlySet<string>): string | undefined {
  const made = ['offline.html', '200.html'].find((name) => there.has(name));
  if (made !== undefined) return made;
  const pages = [...there].filter((path) => path.endsWith('.html') && !NEVER.test(path));
  return pages.length === 1 && pages[0] === 'index.html' ? 'index.html' : undefined;
}

/** Finds the files a pattern such as '/*.wasm' is for. The slash at its start is the folder of the app. */
function patternOf(pattern: string): { pattern: string; fits: (path: string) => boolean } {
  if (!pattern.startsWith('/')) {
    throw new Error(`okeru: a file the app needs starts with /, such as /*.wasm, not ${pattern}`);
  }
  const parts = pattern
    .slice(1)
    .split('*')
    .map((part) => part.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`));
  const whole = new RegExp(`^${parts.join('.*')}$`, 'u');
  return { pattern, fits: (path) => whole.test(path) };
}

const COMPRESSED = ['.br', '.gz', '.zst'];

/** Writes a file, and drops the compressed copies made of what was there: a server would go on serving those. */
async function write(path: string, body: string | Uint8Array): Promise<void> {
  await writeFile(path, body);
  await Promise.all(COMPRESSED.map((ending) => rm(path + ending, { force: true })));
}

/** A base that ends in one slash. */
function baseOf(base = '/'): string {
  // Vite calls a relative base '' or './'
  if (base === '') return './';
  let end = base.length;
  // oxlint-disable-next-line no-restricted-syntax -- goes back over the slashes until there is none
  while (base[end - 1] === '/') end -= 1;
  return `${base.slice(0, end)}/`;
}

export async function finish(folder: string, options: FinishOptions = {}): Promise<Finished> {
  const base = baseOf(options.base);
  const { worker = 'sw.js', leaveOut = () => false } = options;
  const all = await filesIn(folder);
  const elsewhere = new Map<string, string>();
  // oxlint-disable-next-line no-restricted-syntax -- the later folder wins, so they are read in order
  for (const [address, other] of Object.entries(options.also ?? {})) {
    // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
    for (const path of await filesIn(other)) {
      const inside = address.replaceAll(/^\/|\/$/gu, '');
      elsewhere.set(inside === '' ? path : `${inside}/${path}`, join(other, path));
    }
  }

  const there = new Set([...all, ...elsewhere.keys()]);
  const copy = (name: string): boolean =>
    COMPRESSED.some((ending) => name.endsWith(ending) && there.has(name.slice(0, -ending.length)));

  const app = await makeApp(folder, options);
  // oxlint-disable-next-line no-restricted-syntax -- written one after another, as each is drawn only then
  for (const [name, draw] of app.files) {
    await write(join(folder, name), draw());
    if (!all.includes(name)) all.push(name);
  }
  await Promise.all(app.old.map((name) => rm(join(folder, name), { force: true })));
  const now = new Set(all.filter((name) => !app.old.includes(name)));
  const warnings = [
    ...app.notes,
    ...(await checkManifest(app.manifest, { folder, files: now, base })),
  ];
  const offline = options.offline ?? offlineIn(there);
  if (offline !== undefined && !there.has(offline)) {
    throw new Error(`okeru: the page for offline use, ${offline}, is not in ${folder}`);
  }

  const visited = (options.visited ?? []).map((page) => {
    const { path, signedIn = false } = typeof page === 'string' ? { path: page } : page;
    if (!path.startsWith('/')) throw new Error(`okeru: a visited page starts with /, not ${path}`);
    return { path, signedIn };
  });
  const needs = (options.needs ?? []).map(patternOf);
  const code = await ownCode(options.addToWorker);
  const called = await calledIn([
    ...[...now].filter((name) => name !== worker).map((name) => join(folder, name)),
    ...elsewhere.values(),
  ]);
  const started = called.startPwa;
  const { receiving, warnings: sharing } = receivingOf(app.manifest, called.onReceived);
  warnings.push(...sharing);
  const rules = {
    ...rulesOf(options, there, addressOf),
    ...(receiving === undefined ? {} : { received: receiving }),
  };
  if (!started) {
    if ([...now].some((name) => name.endsWith('.html') && !NEVER.test(name))) {
      await write(join(folder, START), startSource(worker));
      now.add(START);
    } else {
      warnings.push('nothing in the folder calls startPwa(), without which nothing works offline');
    }
  }

  const total = createHash('sha256').update(JSON.stringify(visited));
  const files: Build['files'][number][] = [];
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
  // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
  for (const { pattern, fits } of needs) {
    // Said here, since the app would only fail once there is no network
    if (!kept.some(fits)) {
      throw new Error(`okeru: no file that is kept fits ${pattern}, which the app needs`);
    }
  }
  // oxlint-disable-next-line no-restricted-syntax -- the order of the files decides the hash, and only one is in memory at a time
  for (const path of kept) {
    let bytes: Uint8Array = await readFile(elsewhere.get(path) ?? join(folder, path));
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
    const later = big && !path.endsWith('.html') && !needs.some(({ fits }) => fits(path));
    if (later) {
      warnings.push(
        `${path} is ${(bytes.length / MEGABYTE).toFixed(1)} MB. It is not brought to everyone, and is there without a network only once it was used. If the app does not work without it, add it to \`needs\`: '/*${extname(path)}'`,
      );
    }
    if (!later) size += bytes.length;
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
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
  const build: Build = {
    id: total
      .update(JSON.stringify(rules))
      .update(code + workerSource)
      .digest('hex')
      .slice(0, 12),
    files,
    ...(offline === undefined ? {} : { offline: addressOf(offline) }),
    ...(visited.length === 0 ? {} : { visited }),
    ...rules,
  };
  await write(
    join(folder, worker),
    `${code}const BUILD = ${JSON.stringify(build)};\n${workerSource}`,
  );
  return {
    files: files.filter(({ later }) => later !== true).length,
    bytes: size,
    id: build.id,
    offline,
    warnings,
  };
}
