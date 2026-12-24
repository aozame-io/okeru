/**
 * The service worker. finish.ts writes the files of one build into it.
 *
 * A page keeps the files of the build it was opened with, also after a newer build has arrived, so that a part of it
 * that is loaded late is still there. Reloading the page brings the newest build.
 */
/* oxlint-disable no-await-in-loop -- caches are looked through in order, and files are fetched a few at a time */
import type { Build } from './build';

declare const BUILD: Build;

type Waiting = Event & { waitUntil: (work: Promise<unknown>) => void };
type Asked = Waiting & {
  request: Request;
  clientId: string;
  resultingClientId: string;
  respondWith: (answer: Promise<Response>) => void;
};
type Told = Waiting & {
  data: unknown;
  source: { id: string } | null;
  ports: readonly MessagePort[];
};
type Worker = {
  addEventListener: ((name: 'install' | 'activate', listener: (event: Waiting) => void) => void) &
    ((name: 'fetch', listener: (event: Asked) => void) => void) &
    ((name: 'message', listener: (event: Told) => void) => void);
  skipWaiting: () => Promise<void>;
  registration: { scope: string };
  clients: {
    claim: () => Promise<void>;
    matchAll: (options: object) => Promise<readonly { id: string }[]>;
  };
};
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the types of a service worker cannot stand beside those of a page
const worker = globalThis as unknown as Worker;

const { scope } = worker.registration;
/** The names of caches are shared by every app of an origin, so they carry the folder of this one. */
const PREFIX = `okeru:${scope}:`;
const PINS = `${PREFIX}pins`;
/** The build of a page that came from the server. Nobody but the server knows which build that is. */
const SERVER = 'server';
const MINUTE = 60_000;
const LIST = new URL('__okeru/list', scope).href;

const absolute = (path: string): string => new URL(path, scope).href;
const listed = new Map(BUILD.files.map(({ path, hash }) => [absolute(path), hash]));
const pages = new Map(
  BUILD.files.flatMap(({ path, asked = [] }) =>
    asked.map((name) => [absolute(name), absolute(path)]),
  ),
);

const plain = (url: string): string => {
  const at = new URL(url);
  return at.origin + at.pathname;
};

/** An answer that was redirected may not be given to a navigation, so its body is put into a new one. */
const unredirected = (answer: Response): Response =>
  answer.redirected ? new Response(answer.body, { headers: answer.headers }) : answer;

async function buildNames(): Promise<string[]> {
  const names = await caches.keys();
  return names.filter((name) => name.startsWith(PREFIX) && name !== PINS);
}

/** The files of the builds that are here already, by what is in them. */
async function alreadyHere(): Promise<Map<string, { cache: Cache; url: string }>> {
  const here = new Map<string, { cache: Cache; url: string }>();
  for (const name of await buildNames()) {
    const cache = await caches.open(name);
    const list = await cache.match(LIST);
    if (list === undefined) continue;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- this worker wrote it
    const files = (await list.json()) as Build['files'];
    for (const { path, hash } of files) here.set(hash + path, { cache, url: absolute(path) });
  }
  return here;
}

/** A page is asked for by each of its names: some servers have /about and no /about.html, others the reverse. */
async function fromServer({ path, asked = [] }: Build['files'][number]): Promise<Response> {
  const tried: string[] = [];
  for (const name of new Set([path, ...asked])) {
    // Past the browser's own cache, which may still hold a file of the build before
    const answer = await fetch(new Request(absolute(name), { cache: 'reload' }));
    if (answer.ok) return answer;
    tried.push(`${absolute(name)} answered ${String(answer.status)}`);
  }
  throw new Error(`okeru: ${tried.join(', ')}`);
}

async function fill(): Promise<void> {
  const here = await alreadyHere();
  const cache = await caches.open(PREFIX + BUILD.id);
  const waiting = [...BUILD.files];
  const fetchNext = async (): Promise<void> => {
    for (let file = waiting.pop(); file !== undefined; file = waiting.pop()) {
      const url = absolute(file.path);
      const old = here.get(file.hash + file.path);
      const answer = (await old?.cache.match(old.url)) ?? (await fromServer(file));
      await cache.put(url, unredirected(answer));
    }
  };
  await Promise.all(Array.from({ length: 6 }, fetchNext));
  await cache.put(LIST, Response.json(BUILD.files));
}

/** The build of one page, and when the page asked for it. */
type Pin = { build: string; since: number };
const pinned = new Map<string, string>();
const pinUrl = (client: string): string => absolute(`__okeru/pin/${client}`);

/** Remembers the build of a page, also for when the browser stops this worker and starts it again. */
async function pin(client: string, build: string): Promise<void> {
  if (client === '') return;
  pinned.set(client, build);
  const pins = await caches.open(PINS);
  await pins.put(pinUrl(client), Response.json({ build, since: Date.now() } satisfies Pin));
}

async function buildOf(client: string): Promise<string> {
  const known = pinned.get(client);
  if (known !== undefined) return known;
  const pins = await caches.open(PINS);
  const found = await pins.match(pinUrl(client));
  if (found === undefined) return BUILD.id;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- this worker wrote it
  const { build } = (await found.json()) as Pin;
  pinned.set(client, build);
  return build;
}

/**
 * Drops the builds no open page uses. The one before the newest stays: a page the browser holds to go back to
 * (the back/forward cache) is not among the open ones.
 */
async function tidy(): Promise<void> {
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
  const names = await buildNames();
  // caches.keys() is in the order the caches were made
  const before = names.filter((name) => name !== PREFIX + BUILD.id);
  const stay = new Set([PREFIX + BUILD.id, before.at(-1), ...[...used].map((id) => PREFIX + id)]);
  await Promise.all(names.filter((name) => !stay.has(name)).map((name) => caches.delete(name)));
}

async function opened(client: string): Promise<void> {
  await pin(client, BUILD.id);
  await tidy();
}

async function kept(build: string, url: string): Promise<Response | undefined> {
  if (!(await caches.has(PREFIX + build))) return undefined;
  const cache = await caches.open(PREFIX + build);
  return cache.match(url, { ignoreVary: true });
}

/** A file of the first of these builds that has it, or else of any build that is still here. */
async function anywhere(builds: readonly string[], url: string): Promise<Response | undefined> {
  for (const build of builds) {
    const found = await kept(build, url);
    if (found !== undefined) return found;
  }
  const names = await buildNames();
  const others = await Promise.all(names.map((name) => kept(name.slice(PREFIX.length), url)));
  return others.find((found) => found !== undefined);
}

/** Safari plays a video or a sound only when a request for a part of it is answered with that part. */
async function part(request: Request, answer: Response): Promise<Response> {
  const range = /^bytes=(\d*)-(\d*)$/u.exec(request.headers.get('range') ?? '');
  if (range === null) return answer;
  const body = await answer.blob();
  const [, first = '', last = ''] = range;
  if (first === '' && last === '') return answer;
  const start = first === '' ? Math.max(0, body.size - Number(last)) : Number(first);
  const end = first === '' || last === '' ? body.size - 1 : Math.min(Number(last), body.size - 1);
  const headers = new Headers(answer.headers);
  if (start > end) {
    headers.set('content-range', `bytes */${String(body.size)}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('content-range', `bytes ${String(start)}-${String(end)}/${String(body.size)}`);
  headers.set('content-length', String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

async function answerPage(event: Asked): Promise<Response> {
  const url = plain(event.request.url);
  const page = pages.get(url);
  if (page !== undefined) {
    const found = await kept(BUILD.id, page);
    if (found !== undefined) {
      event.waitUntil(opened(event.resultingClientId));
      return found;
    }
  }
  try {
    const answer = await fetch(event.request);
    event.waitUntil(pin(event.resultingClientId, SERVER));
    return answer;
  } catch (error) {
    // Without a network, a page of the app that is not a file (a route) is opened by the page that stands in for it
    const standIn =
      BUILD.offline === undefined ? undefined : await kept(BUILD.id, absolute(BUILD.offline));
    if (standIn === undefined) throw error;
    event.waitUntil(pin(event.resultingClientId, BUILD.id));
    return standIn;
  }
}

async function answerFile(event: Asked): Promise<Response> {
  const { request } = event;
  const url = plain(request.url);
  const build = await buildOf(event.clientId);
  // A worker of a page is a client of its own, and stays with the build of the page
  if (event.resultingClientId !== '') event.waitUntil(pin(event.resultingClientId, build));
  if (build === SERVER) {
    try {
      return await fetch(request);
    } catch (error) {
      const found = await kept(BUILD.id, url);
      if (found === undefined) throw error;
      return part(request, found);
    }
  }
  const found = await anywhere([build, BUILD.id], url);
  return found === undefined ? fetch(request) : part(request, found);
}

async function install(): Promise<void> {
  await fill();
  await worker.skipWaiting();
}

async function activate(): Promise<void> {
  const names = await buildNames();
  // The first time, the open page came from the server a moment ago, and works offline from now on
  if (names.length === 1) {
    await worker.clients.claim();
    const open = await worker.clients.matchAll({ includeUncontrolled: true, type: 'all' });
    await Promise.all(open.map(({ id }) => pin(id, BUILD.id)));
  }
  await tidy();
}

worker.addEventListener('install', (event) => {
  event.waitUntil(install());
});
worker.addEventListener('activate', (event) => {
  event.waitUntil(activate());
});
worker.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== new URL(scope).origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(answerPage(event));
    return;
  }
  const url = plain(request.url);
  // What the page asks for by itself (an API) goes past the worker, unless it is a file
  if (listed.has(url) || request.destination !== '' || /\.\w+$/u.test(url)) {
    event.respondWith(answerFile(event));
  }
});

worker.addEventListener('message', (event) => {
  const { source, ports } = event;
  if (event.data !== 'okeru:build' || source === null) return;
  const tell = async (): Promise<void> => {
    const build = await buildOf(source.id);
    ports[0]?.postMessage(build === BUILD.id ? 'new' : build === SERVER ? 'server' : 'old');
  };
  event.waitUntil(tell());
});
