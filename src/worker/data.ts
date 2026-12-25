/** What is kept of the answers of a server: which of them may be kept, and how all of it is forgotten. */
import { scope, worker } from './shared';

/** The start of the names of the caches with what people have seen. A new build leaves these alone. */
export const DATA = `okeru:${scope}:data:`;

let forgotten = 0;

/**
 * Whether nothing was forgotten since this was called. Look before each cache.put: an answer that was on its way when
 * the person signed out may not be written back.
 */
export function stillKeeping(): () => boolean {
  const before = forgotten;
  return () => before === forgotten;
}

/** Says something to the open pages of the app. */
export async function tellPages(news: object): Promise<void> {
  const pages = await worker.clients.matchAll({ type: 'window' });
  // oxlint-disable-next-line unicorn/require-post-message-target-origin, no-restricted-syntax -- a client of a worker takes no origin. The loop could be a forEach. It stays so that the published files do not change
  for (const page of pages) page.postMessage(news);
}

export async function forget(): Promise<void> {
  forgotten += 1;
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.startsWith(DATA)).map((name) => caches.delete(name)),
  );
  await tellPages({ okeru: 'waiting' });
}

const names = (header: string | null): string[] =>
  (header ?? '').split(',').map((part) => part.split('=')[0]?.trim().toLowerCase() ?? '');

/**
 * Whether an answer may stay on the device. What the server says is for one person only stays where the app said so
 * (`signedIn`). A cookie the answer sets cannot be seen from here.
 */
export function mayKeep(request: Request, answer: Response, signedIn = false): boolean {
  const control = names(answer.headers.get('cache-control'));
  const vary = names(answer.headers.get('vary'));
  if (answer.status !== 200 || control.includes('no-store') || vary.includes('*')) return false;
  const personal =
    control.includes('private') ||
    vary.includes('cookie') ||
    vary.includes('authorization') ||
    request.headers.has('authorization');
  return signedIn || !personal;
}

/** `/articles/*` is in the folder of the app, `https://…/*` anywhere. A star is any text. Queries are not looked at. */
export function matcher(pattern: string): (url: string) => boolean {
  const { origin, pathname } = new URL(pattern.replace(/^\//u, ''), scope);
  const [first = '', ...rest] = (origin + pathname)
    .split('*')
    .map((part) => part.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`));
  const whole = new RegExp(`^${[first, ...rest].join('.*')}$`, 'u');
  return (url) => {
    const at = new URL(url);
    return whole.test(at.origin + at.pathname);
  };
}
