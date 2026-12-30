/** Which files of a build are not for people, and which page is shown where there is no file. */
import { type FilePath, filePath, INDEX } from '../../../core/src/model/names';

/** What a host reads and does not serve, and what only a developer opens. */
export const NEVER =
  /(?:^|\/)(?:\.|_headers$|_redirects$|_routes\.json$|_worker\.js|mockServiceWorker\.js$|404\.html$|500\.html$)|\.map$/u;

/** Pages for every address: one that people write, and those of SvelteKit and Nuxt, React Router and TanStack Start. */
const ANY_ADDRESS = ['offline.html', '200.html', '__spa-fallback.html', '_shell.html'];

/** The page for offline use, when nobody named one. */
export function offlineIn(there: ReadonlySet<FilePath>): FilePath | undefined {
  const made = ANY_ADDRESS.map(filePath).find((name) => there.has(name));
  if (made !== undefined) return made;
  const pages = [...there].filter((path) => path.endsWith('.html') && !NEVER.test(path));
  return pages.length === 1 && pages[0] === INDEX ? pages[0] : undefined;
}
