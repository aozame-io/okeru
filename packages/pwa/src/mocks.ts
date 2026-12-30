/** What okeru knows of Mock Service Worker (MSW), with which an app is developed and tested without its server. */

/** The file of its worker, which `msw init` and its Vite plugin both call so. */
export const MOCKS_FILE = 'mockServiceWorker.js';
export const MOCKS = /\/mockServiceWorker\.js(?:\?|$)/u;
/** What its worker says to a page that it answers. */
export const SAID: readonly string[] = [
  'MOCKING_ENABLED',
  'KEEPALIVE_RESPONSE',
  'REQUEST',
  'RESPONSE',
];
/** Longer than two of the 5 seconds between its messages. */
export const WAIT = 12_000;
/** In the worker of a development server, when the project has MSW. */
export const MOCKED = 'okeruMocked';
