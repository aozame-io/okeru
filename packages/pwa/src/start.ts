/**
 * The script that starts the worker for a page that does not start it by itself. It lies beside the manifest. A file,
 * since a page may forbid inline code. Nothing is read here, since the middleware runs on servers without files.
 */
export const START_FILE = 'okeru-start.js';

/** For the pages of a build, where nothing else starts the worker. */
export const startSource = (worker: string): string =>
  `if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL(${JSON.stringify(worker)}, document.currentScript.src), { updateViaCache: 'none' }).catch(console.warn);\n`;

/** For the pages of a server, where nobody knows whether the page calls startPwa() too. It goes first then. */
export const lateStartSource = `const at = new URL('sw.js', document.currentScript.src);
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register(at, { updateViaCache: 'none' }).catch(console.warn));
`;
