/** What the worker keeps besides the files of the app: answers of an API, and what still has to be sent. */
import { WAITING, waitingIn, type WaitingRequest } from '../waiting';

export type Outbox = {
  get: () => readonly WaitingRequest[];
  /** Calls the listener now and on every change (the contract of a Svelte store). Returns the way to stop. */
  subscribe: (listener: (waiting: readonly WaitingRequest[]) => void) => () => void;
  /** What was sent, to show it or to put it back into the form: `(await read(id))?.json()`. */
  read: (id: string) => Promise<Response | undefined>;
  /** Tries again now: all that waits, or one, also when that one was stopped. */
  send: (id?: string) => Promise<void>;
  /** Gives up on one. */
  drop: (id: string) => Promise<void>;
};

type News = { okeru: 'changed'; url: string } | { okeru: 'waiting' };

function onNews(listener: (news: News) => void): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return () => undefined;
  }
  const hear = ({ data }: MessageEvent): void => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- looked at just below
    const news = data as News | null;
    if (typeof news === 'object' && news !== null && 'okeru' in news) listener(news);
  };
  navigator.serviceWorker.addEventListener('message', hear);
  return () => {
    navigator.serviceWorker.removeEventListener('message', hear);
  };
}

/**
 * Calls the listener when the network answers something else than the kept copy this app was given a moment ago.
 * Returns the way to stop.
 */
export function onChanged(listener: (url: string) => void): () => void {
  return onNews((news) => {
    if (news.okeru === 'changed') listener(news.url);
  });
}

async function tell(message: object): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const found = await navigator.serviceWorker.getRegistration();
  found?.active?.postMessage(message);
}

/** Leaves the worker alone when nothing waits: a busy one is slower to make way for a newer version. */
async function sendIfAny(): Promise<void> {
  const found = await navigator.serviceWorker.getRegistration();
  if (found === undefined) return;
  const waiting = await waitingIn(found.scope);
  if (waiting.length > 0) await tell({ okeru: 'send' });
}
const send = (): void => {
  void sendIfAny();
};

/** Sends what waits when the app opens, comes back to the front, or gets its network back. */
export function sendWhenBack(): void {
  send();
  addEventListener('online', send);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') send();
  });
}

const NONE: readonly WaitingRequest[] = [];

function create(): Outbox {
  let waiting = NONE;
  const listeners = new Set<(waiting: readonly WaitingRequest[]) => void>();
  const look = async (): Promise<void> => {
    const found = await navigator.serviceWorker.getRegistration();
    if (found === undefined) return;
    const now = await waitingIn(found.scope);
    if (now.length === 0 && waiting.length === 0) return;
    waiting = now;
    // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
    for (const listener of listeners) listener(waiting);
  };
  if ('serviceWorker' in navigator) {
    onNews(({ okeru }) => {
      if (okeru === 'waiting') void look();
    });
    void look();
  }
  return {
    get: () => waiting,
    subscribe(listener) {
      listeners.add(listener);
      listener(waiting);
      return () => {
        listeners.delete(listener);
      };
    },
    async read(id) {
      if (!('serviceWorker' in navigator)) return undefined;
      const found = await navigator.serviceWorker.getRegistration();
      if (found === undefined) return undefined;
      const store = await caches.open(`okeru:${found.scope}:data:resend`);
      const answer = await store.match(`${found.scope}__okeru/waiting/${id}`);
      if (answer === undefined) return undefined;
      const headers = new Headers(answer.headers);
      headers.delete(WAITING);
      return new Response(answer.body, { headers });
    },
    send: (id) => tell({ okeru: 'send', id }),
    drop: (id) => tell({ okeru: 'drop', id }),
  };
}

const onServer: Outbox = {
  get: () => NONE,
  subscribe(listener) {
    listener(NONE);
    return () => undefined;
  },
  read: () => Promise.resolve(undefined),
  send: () => Promise.resolve(),
  drop: () => Promise.resolve(),
};
let made: Outbox | undefined;

/** What was sent to one of the `resend` paths without a network, and still waits. */
export function outbox(): Outbox {
  if (typeof document === 'undefined') return onServer;
  made ??= create();
  return made;
}
