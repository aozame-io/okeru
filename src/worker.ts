/**
 * The service worker. finish.ts writes the files of one build into it.
 *
 * A page keeps the files of the build it was opened with, also after a newer build has arrived, so that a part of it
 * that is loaded late is still there. Reloading the page brings the newest build.
 */
import { anywhere, buildOf, fill, kept, pin, SERVER, tidy, whole } from './worker/builds';
import { absolute, own, plain, worker, type Asked } from './worker/shared';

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
    const found = await kept(own.id, page);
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
      own.offline === undefined ? undefined : await kept(own.id, absolute(own.offline));
    if (standIn === undefined) throw error;
    event.waitUntil(pin(event.resultingClientId, own.id));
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
      const found = await kept(own.id, url);
      if (found === undefined) throw error;
      return part(request, found);
    }
  }
  const found = await anywhere([build, own.id], url);
  return found === undefined ? fetch(request) : part(request, found);
}

async function install(): Promise<void> {
  await fill();
  await worker.skipWaiting();
}

async function activate(): Promise<void> {
  const builds = await whole();
  // The first time, the open page came from the server a moment ago, and works offline from now on
  if (builds.length === 1) {
    await worker.clients.claim();
    const open = await worker.clients.matchAll({ includeUncontrolled: true, type: 'all' });
    await Promise.all(open.map(({ id }) => pin(id, own.id)));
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
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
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
    ports[0]?.postMessage(build === own.id ? 'new' : build === SERVER ? 'server' : 'old');
  };
  event.waitUntil(tell());
});
