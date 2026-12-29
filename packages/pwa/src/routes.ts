/** What an app says about addresses that are not files: the page that is shown, or that they are left alone. */
import type { Build } from './build';
import { checkPath } from './extras';

export type Routes = {
  /**
   * The page shown without a network for an address that is not a file. Left out, it is offline.html, 200.html, or
   * index.html where that is the only page, as in a single-page app. Another page for some addresses is
   * `{ '/settings/*': 'settings.html' }`, where the first that fits is taken and '/*' is for the rest.
   */
  offline?: string | Readonly<Record<string, string>>;
  /**
   * The page of the build that is shown at addresses that are not files, at once and without asking the server, such
   * as `{ '/boards/*': 'index.html' }`. The first that fits is taken.
   */
  pages?: Readonly<Record<string, string>>;
  /**
   * Addresses the service worker leaves alone, such as '/api/*'. The browser asks the server for them as if there were
   * no service worker. Goes before everything else that is said about an address.
   */
  ignore?: readonly string[];
};

type Rules = Pick<Build, 'offlineAt' | 'pages' | 'ignore'>;

/** The page for the rest, and what goes into the worker. `check` is for when it is known which files are kept. */
export function routesOf(
  { offline = {}, pages = {}, ignore = [] }: Routes,
  addressOf: (path: string) => string,
): { rest: string | undefined; routes: Rules; check: (kept: readonly string[]) => void } {
  const { '/*': rest, ...some } = typeof offline === 'string' ? { '/*': offline } : offline;
  const [offlineAt, shown] = [Object.entries(some), Object.entries(pages)];
  const all = [...offlineAt, ...shown];
  [...all.map(([path]) => path), ...ignore].forEach((path) => {
    checkPath(path);
    if (!path.startsWith('/')) {
      throw new Error(`okeru: ${path} has to start with /, which is the folder of the app`);
    }
  });
  const rules = (entries: typeof all): { path: string; page: string }[] =>
    entries.map(([path, name]) => ({ path, page: addressOf(name) }));
  return {
    rest,
    routes: {
      ...(offlineAt.length === 0 ? {} : { offlineAt: rules(offlineAt) }),
      ...(shown.length === 0 ? {} : { pages: rules(shown) }),
      ...(ignore.length === 0 ? {} : { ignore }),
    },
    check(kept) {
      const lost = all.find(([, name]) => !name.endsWith('.html') || !kept.includes(name));
      if (lost === undefined) return;
      throw new Error(
        `okeru: ${lost[1]}, the page for ${lost[0]}, is not one of the pages that are kept`,
      );
    },
  };
}
