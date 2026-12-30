/**
 * Pages the server makes, kept once they were seen, so that they open again without a network. Only those the app
 * names are kept, and each with the files it was seen with: a later build has other files.
 */
import { isMoment, type Moment } from '../../../core/src/shape';
import { DATA, matcher, mayKeep, stillKeeping } from './data';
import { own } from './shared';

const PAGES = `${DATA}pages`;
const FILES = `${DATA}files`;
/** The header a copy carries, with the time it was made. */
const AT = 'x-okeru-at';
const MOST = 50;
const DAYS_30 = 30 * 24 * 60 * 60_000;
/** A page that came through the worker is told of again by the page itself, a moment later. */
const MOMENT = 30_000;
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the first moment that there is
const NEVER = 0 as Moment;

const rules = (own.visited ?? []).map(({ path, signedIn }) => ({
  matches: matcher(path),
  signedIn,
}));
const ruleFor = (url: string): (typeof rules)[number] | undefined =>
  rules.find(({ matches }) => matches(url));

/** One without a time is as old as can be. */
const madeAt = (copy: Response): Moment => {
  const at = Number(copy.headers.get(AT));
  return isMoment(at) ? at : NEVER;
};

async function put(cacheName: string, url: string, answer: Response): Promise<void> {
  const headers = new Headers(answer.headers);
  headers.set(AT, String(Date.now()));
  const cache = await caches.open(cacheName);
  await cache.put(url, new Response(answer.body, { headers }));
}

/** What is in a cache, the newest first. */
async function newest(cache: Cache): Promise<{ url: string; at: Moment }[]> {
  const requests = await cache.keys();
  const found = await Promise.all(
    requests.map(async ({ url }) => {
      const copy = await cache.match(url);
      return { url, at: copy === undefined ? NEVER : madeAt(copy) };
    }),
  );
  return found.toSorted((one, other) => other.at - one.at);
}

/** Drops the pages seen longest ago. */
async function trimPages(): Promise<void> {
  const pages = await caches.open(PAGES);
  const all = await newest(pages);
  const stay = all.slice(0, MOST).filter(({ at }) => Date.now() - at < DAYS_30);
  await Promise.all(all.slice(stay.length).map(({ url }) => pages.delete(url)));
}

/** Drops the files older than every page. Only once the files of the page just seen are here again. */
async function trimFiles(): Promise<void> {
  const [pages, files] = await Promise.all([caches.open(PAGES), caches.open(FILES)]);
  const [stay, old] = await Promise.all([newest(pages), newest(files)]);
  const oldest = stay.at(-1)?.at ?? Infinity;
  await Promise.all(old.filter(({ at }) => at < oldest).map(({ url }) => files.delete(url)));
}

/** `signedIn` says for each address whether what is for one person may stay, or undefined when nothing may. */
async function dropFrom(
  cache: Cache,
  signedIn: (url: string) => boolean | undefined,
): Promise<void> {
  const all = await cache.keys();
  await Promise.all(
    all.map(async (request) => {
      const copy = await cache.match(request, { ignoreVary: true });
      const may = signedIn(request.url);
      if (copy !== undefined && (may === undefined || !mayKeep(request, copy, may))) {
        await cache.delete(request, { ignoreVary: true });
      }
    }),
  );
}

/** Drops what an earlier build kept and this one does not: the page is not named any more, or not as `signedIn`. */
export async function tidyVisited(): Promise<void> {
  if (rules.length === 0) {
    await Promise.all([caches.delete(PAGES), caches.delete(FILES)]);
    return;
  }
  if (!(await caches.has(PAGES))) return;
  const [pages, files] = await Promise.all([caches.open(PAGES), caches.open(FILES)]);
  const personal = rules.some(({ signedIn }) => signedIn);
  await Promise.all([
    dropFrom(pages, (url) => ruleFor(url)?.signedIn),
    dropFrom(files, () => personal),
  ]);
  await trimPages();
}

const withoutHash = (url: string): string => url.split('#')[0] ?? url;

/** Keeps a page the server just made, if the app named it and the server does not forbid it. */
export async function keepPage(
  request: Request,
  answer: Response,
  keeping: () => boolean,
): Promise<void> {
  const rule = ruleFor(request.url);
  if (rule === undefined) return;
  const url = withoutHash(request.url);
  const isPage = answer.headers.get('content-type')?.includes('text/html') === true;
  if (isPage && mayKeep(request, answer, rule.signedIn)) {
    if (keeping()) await put(PAGES, url, answer);
    await trimPages();
  } else if (answer.status < 500) {
    // It is gone, or leads to the page to sign in (a redirect, status 0 here). A copy from before is wrong then
    const cache = await caches.open(PAGES);
    await cache.delete(url);
  }
}

/** Whether this app keeps the page at an address. */
export const isVisited = (url: string): boolean => ruleFor(url) !== undefined;

/** A page says that it is shown, and which files it uses. Its address may have changed without the worker seeing it. */
export async function seen(address: string, files: readonly string[]): Promise<void> {
  const rule = ruleFor(address);
  if (rule === undefined) return;
  const keeping = stillKeeping();
  const url = withoutHash(address);
  const pages = await caches.open(PAGES);
  const copy = await pages.match(url);
  if (copy === undefined || Date.now() - madeAt(copy) > MOMENT) {
    const request = new Request(url, { headers: { accept: 'text/html' }, redirect: 'manual' });
    try {
      await keepPage(request, await fetch(request), keeping);
    } catch {
      // Without a network the copy stays as it is
      return;
    }
  }
  if ((await pages.match(url)) === undefined) return;
  await Promise.all(
    files.map(async (file) => {
      if (new URL(file).origin !== location.origin) return;
      const request = new Request(file);
      const answer = await fetch(request);
      if (mayKeep(request, answer, rule.signedIn) && keeping()) await put(FILES, file, answer);
    }),
  );
  await trimFiles();
}

/** The copy of a page, and when it was made. */
export async function copyOf(url: string): Promise<{ page: Response; at: Moment } | undefined> {
  if (!isVisited(url)) return undefined;
  const cache = await caches.open(PAGES);
  const page = await cache.match(withoutHash(url), { ignoreVary: true });
  return page === undefined ? undefined : { page, at: madeAt(page) };
}

/** A file one of the kept pages was seen with. */
export async function fileOfCopy(url: string): Promise<Response | undefined> {
  if (rules.length === 0) return undefined;
  const cache = await caches.open(FILES);
  return cache.match(url, { ignoreVary: true });
}
