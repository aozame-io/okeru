/** The builds in the caches: fetching one, knowing which page uses which, and dropping those nobody uses. */
/* oxlint-disable no-await-in-loop -- caches are looked through in order, and files are fetched a few at a time */
import type { BuildId } from '../../../core/src/model/names';
import {
  type ClientId,
  isMoment,
  isText,
  jsonIn,
  type Moment,
  now,
  tableOf,
} from '../../../core/src/shape';
import type { Build } from '../shared/build';
import { fromServer, isOf, UNSURE, type Whole } from './server';
import { absolute, BUILDS, own, PINS, spelled, unredirected, wait, worker } from './shared';

/** The build of a page that came from the server. Nobody but the server knows which build that is. */
export const SERVER = 'server';
type Of = BuildId | typeof SERVER;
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

/** The builds of which every file came, the oldest first. Of one that was cut off, only some files are here. */
export async function wholeNames(): Promise<string[]> {
  // caches.keys() is in the order the caches were made, and Promise.all keeps it
  const names = await buildNames();
  const lists = await Promise.all(names.map((cacheName) => caches.match(LIST, { cacheName })));
  return names.filter((_, at) => lists[at] !== undefined);
}

/** What fill() wrote, perhaps that of an older version. */
const isList = (files: unknown): files is Build['files'] =>
  Array.isArray(files) &&
  files.map(tableOf).every(({ path, hash }) => isText(path) && isText(hash));

/** The same builds, with their files. With thousands of files these lists take a while to read. */
async function whole(): Promise<Whole[]> {
  const names = await buildNames();
  const found = await Promise.all(
    names.map(async (name): Promise<Whole | undefined> => {
      const list = await caches.match(LIST, { cacheName: name });
      if (list === undefined) return undefined;
      const files = await jsonIn(list);
      return isList(files) ? { name, files } : undefined;
    }),
  );
  return found.filter((build) => build !== undefined);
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
    // oxlint-disable-next-line no-restricted-syntax -- six of these take from one list, so that one slow file does not hold up the others
    for (let file = waiting.pop(); file !== undefined; file = waiting.pop()) {
      try {
        const url = absolute(file.path);
        const name = here.get(file.hash + file.path);
        const old = name === undefined ? undefined : await caches.match(url, { cacheName: name });
        const answer = old ?? (await fromServer(file, last, builds));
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
  // oxlint-disable-next-line no-restricted-syntax -- one big file after another, and stops when there is no space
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
  const name = BUILDS + own.id;
  let cache = await caches.open(name);
  // What came before an install was cut off need not come again
  const before = await cache.keys();
  if (before.length === 0) {
    // When the first install fails, WebKit empties the caches, and then loses what is put into one of the same name.
    // Deleted and made anew, it works
    await caches.delete(name);
    cache = await caches.open(name);
  }
  const came = new Set<string>();
  // oxlint-disable-next-line no-restricted-syntax -- one after another, since an app may have thousands of files
  for (const { url } of before) {
    const file = await cache.match(url, { ignoreVary: true });
    // A file that was only taken because nothing better came may be of the build before
    if (file?.headers.has(UNSURE) === true) await cache.delete(url, { ignoreVary: true });
    else came.add(url);
  }
  const toCome = own.files.filter(({ path }) => !came.has(absolute(path)));
  let files: Files = toCome.filter(({ later }) => later !== true);
  // oxlint-disable-next-line no-restricted-syntax -- tries again after a pause, and stops as soon as every file is here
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
type Pin = { build: Of; since: Moment; copied?: Moment };
async function pinIn(answer: Response | undefined): Promise<Pin | undefined> {
  if (answer === undefined) return undefined;
  const { build, since, copied } = tableOf(await jsonIn(answer));
  if (!isText(build) || !isMoment(since)) return undefined;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- pin() writes no other text there
  return { build: build as Of, since, ...(isMoment(copied) ? { copied } : {}) };
}
const pinned = new Map<ClientId, Pin>();
const pinUrl = (client: ClientId | ''): string => absolute(`__okeru/pin/${client}`);

/** Remembers the build of a page, also for when the browser stops this worker and starts it again. */
export async function pin(client: ClientId, build: Of, copied?: Moment): Promise<void> {
  if (client === '') return;
  const made: Pin = { build, since: now(), ...(copied === undefined ? {} : { copied }) };
  pinned.set(client, made);
  const pins = await caches.open(PINS);
  await pins.put(pinUrl(client), Response.json(made));
}

export async function pinOf(client: ClientId): Promise<Omit<Pin, 'since'>> {
  const known = pinned.get(client);
  if (known !== undefined) return known;
  const pins = await caches.open(PINS);
  const made = await pinIn(await pins.match(pinUrl(client)));
  if (made === undefined) {
    // The app's own code (addToWorker) answered this page. It is of the build that is here now, also once a newer one is
    await pin(client, own.id);
    return { build: own.id };
  }
  pinned.set(client, made);
  return made;
}

/** The builds of the open pages. Forgets the pages that are gone. */
async function usedBuilds(): Promise<Set<string>> {
  const open = await worker.clients.matchAll({ includeUncontrolled: true, type: 'all' });
  const pins = await caches.open(PINS);
  const alive = new Set<string>(open.map(({ id }) => id));
  const used = new Set<string>();
  const written = await pins.keys();
  await Promise.all(
    written.map(async ({ url }) => {
      const found = await pinIn(await pins.match(url));
      // A page that is only just opening is not among the open ones yet
      const stays = alive.has(url.slice(pinUrl('').length)) || now() - (found?.since ?? 0) < MINUTE;
      if (stays && found !== undefined) used.add(found.build);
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
  const names = await buildNames();
  // Most of the time there is no other build, and every page that opens comes by here
  if (names.every((name) => name === BUILDS + own.id)) return;
  const builds = await wholeNames();
  const before = builds.findLast((name) => name !== BUILDS + own.id);
  const stay = new Set([BUILDS + own.id, before, ...[...used].map((id) => BUILDS + id)]);
  await Promise.all(names.filter((name) => !stay.has(name)).map(drop));
}

export async function tidy(): Promise<void> {
  // A newer build that is on its way is not whole yet, and tidies up itself
  const { installing, waiting } = worker.registration;
  if (installing === null && waiting === null) await dropUnused();
}

/** Every file of the app comes by here, so it is one call: opening the cache first would be two more. */
export const kept = (build: string, url: string): Promise<Response | undefined> =>
  caches.match(url, { cacheName: BUILDS + build, ignoreVary: true });

/** A file of the first of these builds that has it, or else of any build that is still here. */
export async function anywhere(
  builds: readonly string[],
  url: string,
): Promise<Response | undefined> {
  // oxlint-disable-next-line no-restricted-syntax -- stops at the first build that has it, as most files are in the first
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

/** Keeps the big files a page loaded before this worker had started, and so past it. */
export async function keepUsed(urls: readonly string[]): Promise<void> {
  const used = new Set(urls.map(spelled));
  // oxlint-disable-next-line no-restricted-syntax -- one after another, since these files are big
  for (const file of own.files) {
    const url = absolute(file.path);
    if (file.later !== true || !used.has(url)) continue;
    if ((await kept(own.id, url)) !== undefined) continue;
    try {
      await keepHeavy(url, await fromServer(file, false));
    } catch {
      // There is no network any more, or the server has a newer build. It is kept when it is used again
    }
  }
}

export const isHeavy = (url: string): boolean => heavy.has(url);
