/**
 * The script that starts the worker for a page that does not start it by itself. It lies beside the manifest. A file,
 * since a page may forbid inline code. Nothing is read here, since the middleware runs on servers without files.
 */
import { MOCKS, MOCKS_FILE, SAID, WAIT } from './mocks';

export const START_FILE = 'okeru-start.js';

/** Starts the worker at `at`, unless MSW answers the page: the same as isMocked() in page/mocks.ts. */
const STARTING = `const workers = navigator.serviceWorker;
const start = () => workers.register(at, { updateViaCache: 'none' }).catch(console.warn);
const begin = async () => {
  const { controller } = workers;
  const found = await workers.getRegistration(at);
  if (![controller, found?.active, found?.waiting, found?.installing].some((one) => ${String(MOCKS)}.test(one?.scriptURL ?? ''))) return start();
  const timer = setTimeout(start, ${String(WAIT)});
  workers.addEventListener('message', ({ data }) => {
    if (${JSON.stringify(SAID)}.includes(data?.type)) clearTimeout(timer);
  });
};
`;

/**
 * For the pages of a build, where nothing else starts the worker. With the worker of MSW among the `files`, the
 * page begins with that one at the same moment, and the browser says nothing of it until it has come.
 */
export const startSource = (worker: string, files: readonly string[]): string =>
  `{
const at = new URL(${JSON.stringify(worker)}, document.currentScript.src);
${STARTING}if (workers !== undefined) ${files.includes(MOCKS_FILE) ? "addEventListener('load', () => setTimeout(begin, 1000))" : 'void begin()'};
}
`;

/** For the pages of a server, where nobody knows whether the page calls startPwa() too. It goes first then. */
export const lateStartSource = `{
const at = new URL('sw.js', document.currentScript.src);
${STARTING}if (workers !== undefined) addEventListener('load', () => void begin());
}
`;
