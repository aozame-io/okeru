/** What every part of the service worker uses: the build, the names of the caches, and addresses. */
import type { ClientId } from '../../../core/src/shape';
import type { Build } from '../shared/build';

declare const BUILD: Build;
/** The build this worker came with. finish.ts writes it above the code. */
export const own = BUILD;

type Waiting = Event & { waitUntil: (work: Promise<unknown>) => void };
export type Asked = Waiting & {
  request: Request;
  clientId: ClientId;
  resultingClientId: ClientId;
  /** The page, asked for while the worker was starting, where that is turned on. */
  preloadResponse?: Promise<Response | undefined>;
  respondWith: (answer: Promise<Response>) => void;
};
type Told = Waiting & {
  data: unknown;
  source: { id: ClientId } | null;
  ports: readonly MessagePort[];
};
export type Pushed = Waiting & {
  data: { text: () => string } | null;
  /** Safari has read the message already, and shows it when the worker does nothing. */
  notification?: unknown;
};
export type Pressed = Waiting & {
  action: string;
  notification: { close: () => void; data: unknown };
};
type Client = {
  id: ClientId;
  url: string;
  postMessage: (message: unknown) => void;
  focus: () => Promise<unknown>;
  navigate: (url: string) => Promise<unknown>;
};
type Worker = {
  addEventListener: ((name: 'install' | 'activate', listener: (event: Waiting) => void) => void) &
    ((name: 'fetch', listener: (event: Asked) => void) => void) &
    ((name: 'message', listener: (event: Told) => void) => void) &
    ((name: 'push', listener: (event: Pushed) => void) => void) &
    ((name: 'notificationclick', listener: (event: Pressed) => void) => void) &
    ((name: 'sync', listener: (event: Waiting & { tag: string }) => void) => void);
  skipWaiting: () => Promise<void>;
  registration: {
    scope: string;
    unregister: () => Promise<boolean>;
    installing: unknown;
    waiting: unknown;
    navigationPreload?: { enable: () => Promise<void>; disable: () => Promise<void> };
    showNotification: (title: string, options: object) => Promise<void>;
    /** Only Chromium has it. */
    sync?: { register: (tag: string) => Promise<void> };
  };
  clients: {
    claim: () => Promise<void>;
    matchAll: (options?: object) => Promise<readonly Client[]>;
    openWindow: (url: string) => Promise<unknown>;
  };
};
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the types of a service worker cannot stand beside those of a page
export const worker = globalThis as unknown as Worker;

export const { scope } = worker.registration;
/** The names of caches are shared by every app of an origin, so they carry the folder of this one. */
const PREFIX = `okeru:${scope}:`;
/** The files of each build. */
export const BUILDS = `${PREFIX}build:`;
/** Which page uses which build. */
export const PINS = `${PREFIX}pins`;

export const absolute = (path: string): string => new URL(path, scope).href;

export const plain = (url: string): string => {
  const at = new URL(url);
  return at.origin + at.pathname;
};

/**
 * The address of a file as the build spells it. Browsers ask for logo@2x.png as it is, and the build has it as
 * logo%402x.png, which is what encodeURIComponent makes of it.
 */
export function spelled(url: string): string {
  const address = plain(url);
  if (!address.startsWith(scope)) return address;
  const parts = address.slice(scope.length).split('/');
  try {
    return scope + parts.map((name) => encodeURIComponent(decodeURIComponent(name))).join('/');
  } catch {
    // A % that stands for nothing. No file of the build is spelled like that
    return address;
  }
}

export const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** An answer that was redirected may not be given to a navigation, so its body is put into a new one. */
export const unredirected = (answer: Response): Response =>
  answer.redirected ? new Response(answer.body, { headers: answer.headers }) : answer;
