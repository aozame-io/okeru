/** Tells the worker which page is shown, so that it can keep the ones the app named. */
import { ask } from './ask';

/** What the page asked for by itself is data, not a part of how the page looks. */
const DATA = new Set(['fetch', 'xmlhttprequest', 'beacon', 'eventsource']);

function tellSeen(): void {
  const files = performance
    .getEntriesByType('resource')
    .filter(
      (entry): entry is PerformanceResourceTiming => entry instanceof PerformanceResourceTiming,
    )
    .filter(({ initiatorType }) => !DATA.has(initiatorType))
    .map(({ name }) => name);
  void ask(navigator.serviceWorker.controller, {
    okeruSeen: location.href,
    files: [...new Set(files)],
  });
}

/** A moment later, the files of the page are here too. */
const soon = (): void => {
  setTimeout(tellSeen, 1000);
};

/** Also a page that a router showed without a load, which never went past the worker. */
export function tellPages(): void {
  if (document.readyState === 'complete') soon();
  else addEventListener('load', soon);
  if ('navigation' in globalThis) navigation.addEventListener('navigatesuccess', soon);
}
