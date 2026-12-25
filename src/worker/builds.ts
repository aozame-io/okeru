/** The builds in the caches: fetching one, knowing which page uses which, and dropping those nobody uses. */
/* oxlint-disable no-await-in-loop -- caches are looked through in order, and files are fetched a few at a time */
import type { Build } from '../build';
import { absolute, BUILDS, own, PINS, unredirected, wait, worker } from './shared';

/** The build of a page that came from the server. Nobody but the server knows which build that is. */
export const SERVER = 'server';
const MINUTE = 60_000;
const LIST = absolute('__okeru/list');

async function buildNames(): Promise<string[]> {
  const names = await caches.keys();
  return names.filter((name) => name.startsWith(BUILDS));
}

/** File by file: a deleted cache keeps its space for as long as a page or a worker still holds it. */
async function drop(name: string): Promise<void> {
  const cache = await caches.open(name);
  const files = await cache.keys();
  await Promise.all(files.map((file) => cache.delete(file)));
  await caches.delete(name);
}

type Whole = { name: string; files: Build['files'] };

/** The builds of which every file came, the oldest first. Of one that was cut off, only some files are here. */
export async function whole(): Promise<Whole[]> {
  const found: Whole[] = [];
  // caches.keys() is in the order the caches were made
  for (const name of await buildNames()) {
    const cache = await caches.open(name);
    const list = await cache.match(LIST);
    if (list === undefined) continue;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- this worker wrote it
    found.push({ name, files: (await list.json()) as Build['files'] });
  }
  return found;
}

/** Whether an answer is what the build wrote. While a build is being uploaded, some files are still the old ones. */
async function isOf(answer: Response, hash: string): Promise<boolean> {
  const body = await answer.clone().arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.startsWith(hash);
}

/** Set on a file that was taken although it is not what the build wrote. */
const UNSURE = 'okeru-unsure';

const marked = (answer: Response): Response => {
  const headers = new Headers(answer.headers);
  headers.set(UNSURE, '1');
  return new Response(answer.body, { headers });
};

/**
 * Whether a file that is not what the build wrote is surely wrong. Some hosts answer with a page for a file that is not
 * there yet. And with a page of the build before, the app would stay the old one until the next build.
 */
async function isWrong(
  answer: Response,
  { path, asked }: Build['files'][number],
  before: readonly Whole[],
): Promise<boolean> {
  if (asked === undefined) return /text\/html/iu.test(answer.headers.get('content-type') ?? '');
  const olds = before.flatMap(({ files }) => files.filter((file) => file.path === path));
  const same = await Promise.all(olds.map(({ hash }) => isOf(answer, hash)));
  return same.includes(true);
}

/** A page is asked for by each of its names: some servers have /about and no /about.html, others the reverse. */
async function fromServer(
  file: Build['files'][number],
  last: boolean,
  before: readonly Whole[],
): Promise<Response> {
  const { path, hash, asked = [] } = file;
  const tried: string[] = [];
  for (const name of new Set([path, ...asked])) {
    // Past the browser's own cache, which may still hold a file of the build before
    const answer = await fetch(new Request(absolute(name), { cache: 'reload' }));
    if (answer.ok && (await isOf(answer, hash))) return answer;
    // A host may change files on their way (put a script into a page, make an image smaller), and does so every time
    if (answer.ok && last && !(await isWrong(answer, file, before))) return marked(answer);
    tried.push(
      `${absolute(name)} ${answer.ok ? 'is of another build' : `answered ${String(answer.status)}`}`,
    );
  }
  throw new Error(`okeru: ${tried.join(', ')}`);
}

const isFull = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'QuotaExceededError';

/** The pauses before trying again what did not come. */
const PAUSES = [2000, 6000];

type Files = Build['files'];

/** Brings files into the cache of this build, from a build that has the same ones or else from the server. */
async function bring(files: Files, last: boolean): Promise<{ missing: Files; errors: unknown[] }> {
  const builds = await whole();
  const here = new Map(
    builds.flatMap((build) => build.files.map(({ path, hash }) => [hash + path, build.name])),
  );
  const cache = await caches.open(BUILDS + own.id);
  const waiting = [...files];
  const missing: Files[number][] = [];
  const errors: unknown[] = [];
  const bringNext = async (): Promise<void> => {
    for (let file = waiting.pop(); file !== undefined; file = waiting.pop()) {
      try {
        const url = absolute(file.path);
        const name = here.get(file.hash + file.path);
        const old = name === undefined ? undefined : await caches.open(name);
        const answer = (await old?.match(url)) ?? (await fromServer(file, last, builds));
        await cache.put(url, unredirected(answer));
      } catch (error) {
        missing.push(file);
        errors.push(error);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, bringNext));
  return { missing, errors };
}

/** The heavy files somebody used in a build before, if they are still the same. */
async function takeOver(files: Files): Promise<void> {
  const builds = await whole();
  const cache = await caches.open(BUILDS + own.id);
  for (const { path, hash } of files) {
    const same = builds.findLast((build) =>
      build.files.some((file) => file.path === path && file.hash === hash),
    );
    if (same === undefined) continue;
    const old = await caches.open(same.name);
    const answer = await old.match(absolute(path));
    try {
      if (answer !== undefined) await cache.put(absolute(path), answer);
    } catch {
      // There is no space for it. It comes from the server again
      return;
    }
  }
}

export async function fill(): Promise<void> {
  const cache = await caches.open(BUILDS + own.id);
  // What came before an install was cut off need not come again
  const before = await cache.matchAll();
  // A file that was only taken because nothing better came may be of the build before
  const came = new Set(before.filter(({ headers }) => !headers.has(UNSURE)).map(({ url }) => url));
  const toCome = own.files.filter(({ path }) => !came.has(absolute(path)));
  let files: Files = toCome.filter(({ later }) => later !== true);
  for (const pause of [...PAUSES, undefined]) {
    const { missing, errors } = await bring(files, pause === undefined);
    if (missing.length === 0) break;
    files = missing;
    const full = errors.find(isFull);
    if (pause === undefined) {
      // What is here helps the next try, but not when space is what it lacks
      if (full !== undefined) await drop(BUILDS + own.id);
      throw full ?? errors[0];
    }
    if (full !== undefined) await dropUnused();
    await wait(pause);
  }
  await takeOver(toCome.filter(({ later }) => later === true));
  await cache.put(LIST, Response.json(own.files));
}

/** The build of one page, when the page asked for it, and when it was made if it is a copy from an earlier visit. */
type Pin = { build: string; since: number; copied?: number };
const pinned = new Map<string, Pin>();
const pinUrl = (client: string): string => absolute(`__okeru/pin/${client}`);

/** Remembers the build of a page, also for when the browser stops this worker and starts it again. */
export async function pin(client: string, build: string, copied?: number): Promise<void> {
  if (client === '') return;
  const made: Pin = { build, since: Date.now(), ...(copied === undefined ? {} : { copied }) };
  pinned.set(client, made);
  const pins = await caches.open(PINS);
  await pins.put(pinUrl(client), Response.json(made));
}

export async function pinOf(client: string): Promise<{ build: string; copied?: number }> {
  const known = pinned.get(client);
  if (known !== undefined) return known;
  const pins = await caches.open(PINS);
  const found = await pins.match(pinUrl(client));
  if (found === undefined) return { build: own.id };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- this worker wrote it
  const made = (await found.json()) as Pin;
  pinned.set(client, made);
  return made;
}

/** The builds of the open pages. Forgets the pages that are gone. */
async function usedBuilds(): Promise<Set<string>> {
  const open = await worker.clients.matchAll({ includeUncontrolled: true, type: 'all' });
  const pins = await caches.open(PINS);
  const alive = new Set(open.map(({ id }) => id));
  const used = new Set<string>();
  const written = await pins.keys();
  await Promise.all(
    written.map(async ({ url }) => {
      const found = await pins.match(url);
      if (found === undefined) return;
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- this worker wrote it
      const { build, since } = (await found.json()) as Pin;
      // A page that is only just opening is not among the open ones yet
      if (alive.has(url.slice(pinUrl('').length)) || Date.now() - since < MINUTE) used.add(build);
      else await pins.delete(url);
    }),
  );
  return used;
}

/**
 * Drops the builds no open page uses. The one before the newest stays: a page the browser holds to go back to
 * (the back/forward cache) is not among the open ones.
 */
async function dropUnused(): Promise<void> {
  const used = await usedBuilds();
  const builds = await whole();
  const before = builds.findLast(({ name }) => name !== BUILDS + own.id);
  const stay = new Set([BUILDS + own.id, before?.name, ...[...used].map((id) => BUILDS + id)]);
  const names = await buildNames();
  await Promise.all(names.filter((name) => !stay.has(name)).map(drop));
}

export async function tidy(): Promise<void> {
  // A newer build that is on its way is not whole yet, and tidies up itself
  const { installing, waiting } = worker.registration;
  if (installing === null && waiting === null) await dropUnused();
}

export async function kept(build: string, url: string): Promise<Response | undefined> {
  if (!(await caches.has(BUILDS + build))) return undefined;
  const cache = await caches.open(BUILDS + build);
  return cache.match(url, { ignoreVary: true });
}

/** A file of the first of these builds that has it, or else of any build that is still here. */
export async function anywhere(
  builds: readonly string[],
  url: string,
): Promise<Response | undefined> {
  for (const build of builds) {
    const found = await kept(build, url);
    if (found !== undefined) return found;
  }
  const names = await buildNames();
  const others = await Promise.all(names.map((name) => kept(name.slice(BUILDS.length), url)));
  return others.find((found) => found !== undefined);
}

const heavy = new Map(
  own.files.filter(({ later }) => later === true).map(({ path, hash }) => [absolute(path), hash]),
);

/** Keeps a heavy file the page just used whole. A part of a video says nothing about the rest. */
export async function keepHeavy(url: string, answer: Response): Promise<void> {
  const hash = heavy.get(url);
  if (hash === undefined || answer.status !== 200 || !(await isOf(answer, hash))) return;
  const cache = await caches.open(BUILDS + own.id);
  try {
    await cache.put(url, unredirected(answer));
  } catch (error) {
    // Without space for it, it goes on coming from the server
    if (!isFull(error)) throw error;
  }
}

export const isHeavy = (url: string): boolean => heavy.has(url);
