/** What an app says about addresses: which page is shown at one, and which are not for the worker at all. */
import { matcher } from './data';
import { absolute, own } from './shared';

/** Finds the page of the first rule that fits an address. */
function finder(
  rules: readonly { path: string; page: string }[] = [],
): (url: string) => string | undefined {
  const all = rules.map(({ path, page }) => ({ fits: matcher(path), page: absolute(page) }));
  return (url) => all.find(({ fits }) => fits(url))?.page;
}

/** The page of the build that is shown at an address, whether there is a network or not. */
export const pageAt = finder(own.pages);
/** The page that is shown at an address when there is no network, where it is not the one for the rest. */
export const offlineAt = finder(own.offlineAt);

const ignored = (own.ignore ?? []).map(matcher);
export const isIgnored = (url: string): boolean => ignored.some((fits) => fits(url));
