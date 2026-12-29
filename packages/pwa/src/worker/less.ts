/**
 * Stands in for more.ts in the worker of an app that uses none of `keep`, `resend`, `visited`, `pages`, `ignore`,
 * `offline` by address and onReceived(), so that its people do not load code that never runs. pack.ts puts it there.
 */
import { DATA } from './data';
// oxlint-disable-next-line import/no-namespace -- only its types: everything here has the shape of what it stands in for
import type * as more from './more';

const nothing = (): undefined => undefined;
const nothingLater = (): Promise<undefined> => Promise.resolve(undefined);

export const answerSent: typeof more.answerSent = nothing;
export const answerKept: typeof more.answerKept = nothing;
export const answerShared: typeof more.answerShared = nothing;
export const copyOf: typeof more.copyOf = nothingLater;
export const fileOfCopy: typeof more.fileOfCopy = nothingLater;
export const keepPage: typeof more.keepPage = nothingLater;
export const seen: typeof more.seen = nothingLater;
export const isVisited: typeof more.isVisited = () => false;
export const pageAt: typeof more.pageAt = nothing;
export const offlineAt: typeof more.offlineAt = nothing;
export const isIgnored: typeof more.isIgnored = () => false;

/** Drops what an earlier build kept. What still waits to be sent stays: resend.ts is in every worker. */
export const tidyData: typeof more.tidyData = async () => {
  const names = await caches.keys();
  const old = names.filter((name) =>
    ['keep:', 'pages', 'files'].some((kind) => name.startsWith(DATA + kind)),
  );
  await Promise.all(old.map((name) => caches.delete(name)));
};
