/**
 * Notifications for the windows of `@okeru/webview`. No push service reaches those, so they ask the server themselves while the app
 * runs, and what they are to show waits here until they do.
 */
import { isText, isTexts, tableIn } from '../../../core/src/shape';
import type { NoticeMessage } from './message';

/** One notification that waits for a window. It is plain JSON, to be kept in any database. */
export type WaitingNotice = {
  /** Different for every one. */
  id: string;
  /** The `endpoint` of the device it is for. */
  endpoint: string;
  /** What it says, and until when it is worth something. */
  text: string;
};
/** Where they wait. All of it is by the server alone, and nothing that a page sent gets in. */
export type PushQueue = {
  add: (notice: WaitingNotice) => unknown;
  /** Those of one device, the oldest first. */
  all: (endpoint: string) => readonly WaitingNotice[] | Promise<readonly WaitingNotice[]>;
  /** The device has them, or they are too old. */
  remove: (ids: readonly string[]) => unknown;
};

/** More than that nobody reads, and a window that never comes again would fill the server. */
const MOST = 50;
const MOST_DEVICES = 10_000;
/** In the memory of the server: gone when it starts again, and not seen by a second one. */
export function queueInMemory(): PushQueue {
  const kept = new Map<string, WaitingNotice[]>();
  return {
    add(notice) {
      const { endpoint } = notice;
      const before = kept.get(endpoint) ?? [];
      // The one that was used last is at the end
      kept.delete(endpoint);
      kept.set(endpoint, [...before, notice].slice(-MOST));
      const oldest = kept.size > MOST_DEVICES ? kept.keys().next().value : undefined;
      if (oldest !== undefined) kept.delete(oldest);
    },
    all: (endpoint) => kept.get(endpoint) ?? [],
    remove(ids) {
      kept.forEach((all, endpoint) => {
        const left = all.filter(({ id }) => !ids.includes(id));
        if (left.length === 0) kept.delete(endpoint);
        else if (left.length < all.length) kept.set(endpoint, left);
      });
    },
  };
}

const ENDPOINT = /^okeru-window:[\w-]{43}$/u;
/** A word that nobody can guess. Whoever has it can read what is sent to this window. */
export const isWindow = (endpoint: string): boolean => ENDPOINT.test(endpoint);

/** One that was sent for right now still has to get there. */
const LEAST = 60_000;
export const written = (notice: NoticeMessage, hours: number): string =>
  JSON.stringify({ until: Date.now() + Math.max(LEAST, hours * 3_600_000), notice });

/** In milliseconds. `Bun.serve()` ends a request after 10 seconds without a word, and some hosts do so, too. */
const HOLDS = 8000;
/** Another process of the server may have added one, so it is looked at now and then. */
const LOOKS = 2000;

/** Whether the window asks for what waits, and does not sign up. */
export const isAsking = (said: Readonly<Record<string, unknown>>): boolean => isTexts(said['got']);

type Come = { id: string; notice: unknown };
function readIn({ id, text }: WaitingNotice): Come & { until: number } {
  const { until, notice } = tableIn(text);
  return { id, notice, until: Number(until) };
}
/** Answers with what waits for this window, or once there is something. `got`: those that it has shown already. */
export async function handOut(
  queue: PushQueue,
  said: Readonly<Record<string, unknown>>,
  signal: AbortSignal,
): Promise<Response | undefined> {
  const { endpoint, got } = said;
  if (!isText(endpoint) || !isWindow(endpoint) || !isTexts(got)) return undefined;
  const end = Date.now() + HOLDS;
  const look = async (): Promise<Come[]> => {
    const all = await queue.all(endpoint);
    const read = all.map(readIn);
    const left = read.filter(({ id, until }) => until > Date.now() && !got.includes(id));
    const over = read.filter((one) => !left.includes(one));
    if (over.length > 0) await queue.remove(over.map(({ id }) => id));
    if (left.length > 0 || signal.aborted || Date.now() + LOOKS > end)
      return left.map(({ id, notice }) => ({ id, notice }));
    await new Promise((resolve) => {
      setTimeout(resolve, LOOKS);
    });
    return look();
  };
  return Response.json(await look(), { headers: { 'cache-control': 'no-store' } });
}
