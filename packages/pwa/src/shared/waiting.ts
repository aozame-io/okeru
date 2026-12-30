import { isMoment, isText, tableIn } from '../../../core/src/shape';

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

type About = Omit<WaitingRequest, 'id'>;
/** What the worker wrote beside it, or nothing for what cannot be sent. */
export function aboutOf(answer: Response): About | undefined {
  const { url, method, since, stopped } = tableIn(answer.headers.get(WAITING));
  if (!isText(url) || !isText(method) || !isMoment(since)) return undefined;
  const why: Pick<About, 'stopped'> =
    stopped === 'old' || typeof stopped === 'number' ? { stopped } : {};
  return { url, method, since, ...why };
}

/** What waits in the app of this scope, the oldest first. */
export async function waitingIn(scope: string): Promise<WaitingRequest[]> {
  const name = `okeru:${scope}:data:resend`;
  if (!(await caches.has(name))) return [];
  const store = await caches.open(name);
  const keys = await store.keys();
  const all = await Promise.all(
    keys.map(async ({ url: key }) => {
      const found = await store.match(key);
      const about = found === undefined ? undefined : aboutOf(found);
      const id = key.slice(key.lastIndexOf('/') + 1);
      return about === undefined ? [] : [{ id, ...about }];
    }),
  );
  return all.flat().toSorted((a, b) => a.since - b.since);
}
