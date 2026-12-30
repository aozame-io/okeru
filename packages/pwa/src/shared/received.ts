/** What another app shared, as the worker writes it down and the page reads it. */
export const RECEIVED = 'okeru-received';

/** The names the fields of the form have, as the manifest says them in `share_target`. */
export type Fields = { title?: string; text?: string; url?: string; files?: readonly string[] };

export const receivedCache = (scope: string): string => `okeru:${scope}:data:received`;

const DAY = 86_400_000;
/** Whether nobody took it for a day. The time it came is the start of its name. */
export const isStale = (key: string): boolean =>
  Date.now() - Number(/\/(\d+)-[^/]*$/u.exec(key)?.[1]) > DAY;
