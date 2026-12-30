/**
 * Stands above the worker of MSW and that of okeru where both are in one file, `mockServiceWorker.js` (see
 * build/mocks.ts). MSW is asked first. What it lets through comes to okeru, and only then to the network, so nothing
 * that MSW made up ever reaches a cache of okeru.
 */
import { tableOf } from '../../../core/src/shape';
import type { Asked } from './shared';

type Hear<Event> = (event: Event) => void;
type Post = (this: Client, message: unknown, transfer?: Transferable[]) => void;
type Client = { id: string; postMessage: Post };
type Told = { data: unknown; source: Client | null; waitUntil: (work: Promise<unknown>) => void };
type Tell = (event: Told) => unknown;
type Listen = {
  (name: 'fetch', hear: Hear<Asked>): void;
  (name: 'message', hear: Hear<Told>): void;
  (name: string, hear: Hear<Pick<Told, 'waitUntil'>>): void;
};
type Scope = {
  addEventListener: Listen;
  skipWaiting: () => Promise<void>;
  Client: { prototype: Client };
  clients: { get: (id: string) => Promise<Client | undefined> };
  registration: {
    scope: string;
    active: { scriptURL: string } | null;
    installing: unknown;
    waiting: unknown;
    unregister: () => Promise<boolean>;
  };
  /** What the code of MSW gets under the names `addEventListener` and `fetch`. */
  okeruMocks: readonly [Listen, typeof fetch];
};
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the types of a service worker cannot stand beside those of a page
const worker = globalThis as unknown as Scope;
const listen = worker.addEventListener.bind(worker);
const network = fetch.bind(globalThis);

/** The listeners of okeru, and of the app's own code (addToWorker). */
const others: Hear<Asked>[] = [];
/** Which event a request of MSW came from: it goes on with copies. */
const events = new WeakMap<Request, Asked>();

/** The part of an event that these listeners read. Its request and what becomes of the answer are ours. */
type Part = Pick<
  Asked,
  'request' | 'clientId' | 'resultingClientId' | 'preloadResponse' | 'waitUntil' | 'respondWith'
>;
function like(event: Asked, request: Request, respondWith: Asked['respondWith']): Asked {
  const { clientId, resultingClientId, preloadResponse } = event;
  const waitUntil = (work: Promise<unknown>): void => {
    event.waitUntil(work);
  };
  const part: Part = {
    request,
    clientId,
    resultingClientId,
    waitUntil,
    respondWith,
    ...(preloadResponse === undefined ? {} : { preloadResponse }),
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see Part
  return part as Asked;
}

function answerOf(event: Asked, request: Request): Promise<Response> | undefined {
  let answer: Promise<Response> | undefined;
  others.some((hear) => {
    hear(
      like(event, request, (given) => {
        answer = given;
      }),
    );
    return answer !== undefined;
  });
  return answer;
}

/**
 * The pages that MSW answers. Its worker holds them in memory. One that a newer build brings begins with none, and
 * would let their requests go to the server.
 */
const MOCKED = `okeru:${worker.registration.scope}:mocked`;
const urlOf = (id: string): string => new URL(`__okeru/${id}`, worker.registration.scope).href;
const known = new Set<string>();
/** Those that told an earlier worker. MSW in the page listens to that one only, and page/relay.ts helps. */
const earlier = new Set<string>();
let tell: Tell | undefined;

async function remember(id: string): Promise<void> {
  known.add(id);
  earlier.delete(id);
  const cache = await caches.open(MOCKED);
  await cache.put(urlOf(id), new Response());
  const pages = await cache.keys();
  await Promise.all(
    pages.map(async (page) => {
      const open = await worker.clients.get(page.url.slice(urlOf('').length));
      if (open === undefined) await cache.delete(page);
    }),
  );
}
async function forget(id: string): Promise<void> {
  known.delete(id);
  const cache = await caches.open(MOCKED);
  await cache.delete(urlOf(id));
}
/** Tells MSW of a page that told the worker before this one. */
async function tellAgain(id: string): Promise<void> {
  if ((await caches.match(urlOf(id), { cacheName: MOCKED })) === undefined) return;
  const source = await worker.clients.get(id);
  if (source === undefined || known.has(id)) return;
  earlier.add(id);
  const works: unknown[] = [];
  const waitUntil = (work: Promise<unknown>): void => {
    works.push(work);
  };
  works.push(tell?.({ data: 'MOCK_ACTIVATE', source, waitUntil }));
  await Promise.all(works);
  known.add(id);
}
/** Many requests may come at once, and MSW is told once. */
const telling = new Map<string, Promise<void>>();
async function toldOnce(id: string): Promise<void> {
  const work = telling.get(id) ?? tellAgain(id);
  telling.set(id, work);
  await work;
  telling.delete(id);
}

const { prototype } = worker.Client;
const { postMessage: post } = prototype;
prototype.postMessage = function pack(message, transfer = []) {
  // Everything MSW says is called like this, and nothing of okeru
  const { type } = tableOf(message);
  const isMocks = typeof type === 'string' && /^[A-Z_]+$/u.test(type);
  post.call(this, isMocks && earlier.has(this.id) ? { okeruMocks: message } : message, transfer);
};

/** Copies of a request still tell which event they came from. */
function follow(event: Asked): void {
  const { request } = event;
  events.set(request, event);
  Object.defineProperty(request, 'clone', {
    value: () => {
      const copy = Request.prototype.clone.call(request);
      events.set(copy, event);
      return copy;
    },
  });
}

const listenMocks = (name: string, hear: Hear<never>): void => {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- each name has an event of its own
  const heard = hear as Hear<unknown>;
  if (name === 'message') {
    tell = heard;
    listen('message', (event) => {
      const { data, source } = event;
      if (source !== null && data === 'MOCK_ACTIVATE') event.waitUntil(remember(source.id));
      if (source !== null && data === 'CLIENT_CLOSE') event.waitUntil(forget(source.id));
      heard(event);
    });
  } else if (name === 'fetch') {
    const answer = (event: Asked): Promise<Response> | undefined => {
      let mocked: Promise<Response> | undefined;
      heard(
        like(event, event.request, (given) => {
          mocked = given;
        }),
      );
      return mocked ?? answerOf(event, event.request);
    };
    listen('fetch', (event) => {
      const { request, clientId } = event;
      const { installing, waiting } = worker.registration;
      // MSW asks the page that is left. Chromium sometimes never brings it an answer while a newer worker is about to take
      // over, and the next page would not open
      if (request.mode === 'navigate' && (installing !== null || waiting !== null)) {
        const own = answerOf(event, request);
        if (own !== undefined) event.respondWith(own);
        return;
      }
      follow(event);
      const late = async (): Promise<Response> => {
        await toldOnce(clientId);
        return answer(event) ?? network(request);
      };
      const found = clientId === '' || known.has(clientId) ? answer(event) : late();
      if (found !== undefined) event.respondWith(found);
    });
  } else listen(name, heard);
};
const fetchMocks = (input: Request, init?: RequestInit): Promise<Response> => {
  const event = events.get(input);
  return (event && answerOf(event, input)) ?? network(input, init);
};
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- MSW calls it with a request only
worker.okeruMocks = [listenMocks, fetchMocks as typeof fetch];

// MSW takes the worker away with its last page, and the app would not open without a network
worker.registration.unregister = () => Promise.resolve(false);
const NUDGES = [3500, 5000, 8000];
/**
 * A page that opens finds the newer worker just when MSW starts in it. What MSW says to a worker that is being replaced
 * is lost, and it would wait for the answer for good.
 */
const START = 2000;
const { active } = worker.registration;
const isNewer = active?.scriptURL === location.href;
const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
/** Without its files okeru leaves everything to the network. MSW has to start all the same. */
async function orWarn(work: Promise<unknown>): Promise<void> {
  try {
    await work;
  } catch (error) {
    console.warn('okeru: the app was not kept for use without a network', error);
  }
}

worker.addEventListener = (name: string, hear: Hear<never>): void => {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- each name has an event of its own
  const heard = hear as Hear<unknown>;
  if (name === 'fetch') others.push(heard);
  else if (name === 'install') {
    listen('install', (event) => {
      // Chromium sometimes forgets that this worker is not to wait, when the one before it was busy with a page
      NUDGES.forEach((pause) => {
        setTimeout(() => void worker.skipWaiting(), pause);
      });
      if (isNewer) event.waitUntil(wait(START));
      heard({
        waitUntil: (work: Promise<unknown>) => {
          event.waitUntil(orWarn(work));
        },
      });
    });
  } else listen(name, heard);
};
