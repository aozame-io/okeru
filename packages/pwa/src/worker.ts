/**
 * The service worker. finish.ts writes the files of one build into it.
 *
 * A page keeps the files of the build it was opened with, also after a newer build has arrived, so that a part of it
 * that is loaded late is still there. Reloading the page brings the newest build.
 */
import {
  anywhere,
  fill,
  isHeavy,
  keepHeavy,
  keepUsed,
  kept,
  pin,
  pinOf,
  SERVER,
  tidy,
  wholeNames,
} from './worker/builds';
import { forget, stillKeeping } from './worker/data';
import {
  answerKept,
  answerSent,
  answerShared,
  copyOf,
  fileOfCopy,
  isIgnored,
  isVisited,
  keepPage,
  offlineAt,
  pageAt,
  seen,
  tidyData,
} from './worker/more';
import { part } from './worker/part';
import { pressed, pushed } from './worker/push';
import { dropWaiting, sendWaiting, synced } from './worker/resend';
import { absolute, own, plain, scope, spelled, worker, type Asked } from './worker/shared';

const listed = new Map(own.files.map(({ path, hash }) => [absolute(path), hash]));
const pages = new Map(
  own.files.flatMap(({ path, asked = [] }) =>
    asked.map((name) => [absolute(name), absolute(path)]),
  ),
);

async function opened(client: string): Promise<void> {
  await pin(client, own.id);
  await tidy();
}

async function answerPage(event: Asked): Promise<Response> {
  const url = spelled(event.request.url);
  // A file at the address, such as a PDF, comes before the page for all of them
  const page = pages.get(url) ?? (listed.has(url) ? undefined : pageAt(url));
  if (page !== undefined) {
    const found = await kept(own.id, page);
    if (found !== undefined) {
      event.waitUntil(opened(event.resultingClientId));
      return found;
    }
  }
  try {
    const keeping = stillKeeping();
    const early = await event.preloadResponse;
    // Without a network Firefox gives an answer that is an error here, where the others throw
    const answer =
      early === undefined || early.type === 'error' ? await fetch(event.request) : early;
    event.waitUntil(pin(event.resultingClientId, SERVER));
    if (isVisited(event.request.url))
      event.waitUntil(keepPage(event.request, answer.clone(), keeping));
    return answer;
  } catch (error) {
    const copy = await copyOf(event.request.url);
    if (copy !== undefined) {
      event.waitUntil(pin(event.resultingClientId, SERVER, copy.at));
      return copy.page;
    }
    // A file that is opened by a link, such as a PDF
    const file = listed.has(url) ? await kept(own.id, url) : undefined;
    if (file !== undefined) return file;
    // Without a network, a page of the app that is not a file (a route) is opened by the page that stands in for it
    const name = offlineAt(url) ?? (own.offline === undefined ? undefined : absolute(own.offline));
    const standIn = name === undefined ? undefined : await kept(own.id, name);
    if (standIn === undefined) throw error;
    event.waitUntil(pin(event.resultingClientId, own.id));
    return standIn;
  }
}

async function fetchFile(event: Asked, url: string): Promise<Response> {
  const answer = await fetch(event.request);
  if (isHeavy(url)) event.waitUntil(keepHeavy(url, answer.clone()));
  return answer;
}

async function answerFile(event: Asked): Promise<Response> {
  const { request } = event;
  const url = spelled(request.url);
  // What was kept beside a page has the address the page used
  const asked = plain(request.url);
  const { build, copied } = await pinOf(event.clientId);
  // A worker of a page is a client of its own, and stays with the build of the page
  if (event.resultingClientId !== '') event.waitUntil(pin(event.resultingClientId, build, copied));
  if (build === SERVER) {
    // The server may no longer have the files of a page that was made earlier
    const old = copied === undefined ? undefined : await fileOfCopy(asked);
    if (old !== undefined) return part(request, old);
    try {
      return await fetchFile(event, url);
    } catch (error) {
      const found = (await kept(own.id, url)) ?? (await fileOfCopy(asked));
      if (found === undefined) throw error;
      return part(request, found);
    }
  }
  const found = await anywhere([build, own.id], url);
  return found === undefined ? fetchFile(event, url) : part(request, found);
}

async function install(): Promise<void> {
  await fill();
  await worker.skipWaiting();
}

/**
 * A page of the server is asked for while the worker starts, which is not worth it for pages that are here. The browser
 * asks a second time for a page the worker leaves alone, and a link to sign in may work only once.
 */
async function preload(): Promise<void> {
  const { navigationPreload } = worker.registration;
  await (pages.has(scope) || own.ignore !== undefined
    ? navigationPreload?.disable()
    : navigationPreload?.enable());
}

async function activate(): Promise<void> {
  await preload();
  const builds = await wholeNames();
  // The first time, the open page came from the server a moment ago, and works offline from now on
  if (builds.length === 1) {
    await worker.clients.claim();
    const open = await worker.clients.matchAll({ includeUncontrolled: true, type: 'all' });
    await Promise.all(open.map(({ id }) => pin(id, own.id)));
  }
  await Promise.all([tidy(), tidyData()]);
}

worker.addEventListener('install', (event) => {
  event.waitUntil(install());
});
worker.addEventListener('activate', (event) => {
  event.waitUntil(activate());
});
/** What each part answers. The first that takes a request has it, and what nobody takes goes past the worker. */
function take(event: Asked): Promise<Response> | undefined {
  const { request } = event;
  if (isIgnored(request.url)) {
    if (request.mode === 'navigate') event.waitUntil(pin(event.resultingClientId, SERVER));
    return undefined;
  }
  const { origin } = new URL(request.url);
  const here = origin === location.origin;
  if (request.method !== 'GET') return answerShared(event) ?? answerSent(event);
  if (here && request.mode === 'navigate') return answerPage(event);
  const url = plain(request.url);
  if (here && listed.has(spelled(url))) return answerFile(event);
  const found = answerKept(event);
  if (found !== undefined || !here) return found;
  // What the page asks for by itself (an API) goes past the worker, unless it is a file
  return request.destination !== '' || /\.\w+$/u.test(url) ? answerFile(event) : undefined;
}

worker.addEventListener('fetch', (event) => {
  const found = take(event);
  if (found !== undefined) event.respondWith(found);
});
worker.addEventListener('push', (event) => {
  event.waitUntil(pushed(event));
});
worker.addEventListener('notificationclick', (event) => {
  event.waitUntil(pressed(event));
});
worker.addEventListener('sync', (event) => {
  event.waitUntil(synced(event.tag));
});

/** What a page says, and what it is told. */
async function hear(client: string, data: unknown): Promise<unknown> {
  if (data === 'okeru:build') {
    const { build } = await pinOf(client);
    return build === own.id ? 'new' : build === SERVER ? 'server' : 'old';
  }
  if (data === 'okeru:copied') {
    const { copied } = await pinOf(client);
    return copied;
  }
  if (data === 'okeru:forget') return forget();
  if (typeof data === 'object' && data !== null && 'okeruSeen' in data) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the page's side of okeru wrote it
    const { okeruSeen, files } = data as { okeruSeen: string; files: string[] };
    await seen(okeruSeen, files);
  }
  if (typeof data === 'object' && data !== null && 'okeruUsed' in data) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the page's side of okeru wrote it
    await keepUsed((data as { okeruUsed: string[] }).okeruUsed);
  }
  if (typeof data === 'object' && data !== null && 'okeru' in data) {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the page's side of okeru wrote it
    const { okeru, id } = data as { okeru: string; id?: string };
    if (okeru === 'send') await sendWaiting(id);
    if (okeru === 'drop' && id !== undefined) await dropWaiting(id);
  }
  return undefined;
}

worker.addEventListener('message', (event) => {
  const { source, ports } = event;
  if (source === null) return;
  const tell = async (): Promise<void> => {
    const answer = await hear(source.id, event.data);
    ports[0]?.postMessage(answer);
  };
  event.waitUntil(tell());
});
