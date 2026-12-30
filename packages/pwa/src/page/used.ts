/** Tells a worker that has just started which big files the page loaded without it, so that it can keep them. */
import { BIG } from '../shared/build';
import { ask } from './ask';

/** What is played comes in parts, and is not kept for having been played. */
const PLAYED = new Set(['video', 'audio']);

export function tellUsed(): void {
  // Also those that are still on their way: they went past the worker, and are told of when they have come
  new PerformanceObserver((list) => {
    const urls = list
      .getEntries()
      .filter(
        (entry): entry is PerformanceResourceTiming => entry instanceof PerformanceResourceTiming,
      )
      .filter(
        ({ decodedBodySize, initiatorType }) => decodedBodySize > BIG && !PLAYED.has(initiatorType),
      )
      .map(({ name }) => name.split(/[?#]/u)[0] ?? name);
    if (urls.length > 0) void ask(navigator.serviceWorker.controller, { okeruUsed: urls });
  }).observe({ type: 'resource', buffered: true });
}
