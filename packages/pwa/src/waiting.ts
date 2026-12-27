/** What was sent without a network, as the worker writes it down and the page reads it. */
export type WaitingRequest = {
  id: string;
  url: string;
  method: string;
  /** When it was sent, in milliseconds as of Date.now(). */
  since: number;
  /** Why it is not tried any more: what the server answered, or 'old' after a week. */
  stopped?: number | 'old';
};

export const WAITING = 'okeru-waiting';

/** What waits in the app of this scope, the oldest first. */
export async function waitingIn(scope: string): Promise<WaitingRequest[]> {
  const name = `okeru:${scope}:data:resend`;
  if (!(await caches.has(name))) return [];
  const store = await caches.open(name);
  const keys = await store.keys();
  const all = await Promise.all(
    keys.map(async ({ url: key }) => {
      const found = await store.match(key);
      if (found === undefined) return [];
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the worker wrote it
      const about = JSON.parse(found.headers.get(WAITING) ?? '{}') as Omit<WaitingRequest, 'id'>;
      const { url, method, since, stopped } = about;
      const id = key.slice(key.lastIndexOf('/') + 1);
      return [{ id, url, method, since, ...(stopped === undefined ? {} : { stopped }) }];
    }),
  );
  return all.flat().toSorted((a, b) => a.since - b.since);
}
