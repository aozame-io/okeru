/** What an app says about addresses that are not files: the page that is shown, or that they are left alone. */
import {
  entriesOf,
  type FileAddress,
  type FilePath,
  type OwnPattern,
} from '../../../core/src/model/names';
import type { Build, PageRule } from '../shared/build';
import type { Settings } from './model/options';

type Rules = Pick<Build, 'offlineAt' | 'pages' | 'ignore'>;

type Shown = readonly [OwnPattern, FilePath];
/** The address that stands for all that no other rule is for. */
const REST = '/*';

/** The page for the rest, and what goes into the worker. `check` is for when it is known which files are kept. */
export function routesOf(
  { offline = {}, pages = {}, ignore = [] }: Pick<Settings, 'offline' | 'pages' | 'ignore'>,
  addressOf: (path: FilePath) => FileAddress,
): { rest: FilePath | undefined; routes: Rules; check: (kept: readonly FilePath[]) => void } {
  const named: readonly Shown[] = typeof offline === 'string' ? [] : entriesOf(offline);
  const rest = typeof offline === 'string' ? offline : named.find(([path]) => path === REST)?.[1];
  const offlineAt = named.filter(([path]) => path !== REST);
  const shown: readonly Shown[] = entriesOf(pages);
  const rules = (entries: readonly Shown[]): PageRule[] =>
    entries.map(([path, name]) => ({ path, page: addressOf(name) }));
  return {
    rest,
    routes: {
      ...(offlineAt.length === 0 ? {} : { offlineAt: rules(offlineAt) }),
      ...(shown.length === 0 ? {} : { pages: rules(shown) }),
      ...(ignore.length === 0 ? {} : { ignore }),
    },
    check(kept) {
      const lost = [...offlineAt, ...shown].find(
        ([, name]) => !name.endsWith('.html') || !kept.includes(name),
      );
      if (lost === undefined) return;
      throw new Error(
        `okeru: ${lost[1]}, the page for ${lost[0]}, is not one of the pages that are kept`,
      );
    },
  };
}
