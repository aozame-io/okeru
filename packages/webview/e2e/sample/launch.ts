/** An app that is opened again while it is open (../launch.ts). */
import { signInAt } from '../../src/inPage';
import { write, type Handle } from './file';

export type Launch = { targetURL: string; files: readonly Handle[] };

const FOUND = 'found';
const LINK = 'link';
const SERVICE = 'https://sign-in.invalid/authorize?a=1&b=2';
const BACK = 'okerusample://signed-in';
const placeOf = (address: string): string => {
  const { pathname, search } = new URL(address);
  return pathname + search;
};
const pause = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 100);
  });

/** The one that waits for the next launch, in place of the page that takes the first one. */
let next: ((launch: Launch) => void) | undefined;
/** Whether somebody waited for it. */
export function came(launch: Launch): boolean {
  const waiting = next;
  next = undefined;
  waiting?.(launch);
  return waiting !== undefined;
}

/** All come to this one window. Then it is loaded again, and gets the last one once more. */
export async function withLaunches(handle: Handle): Promise<void> {
  const found: Record<string, unknown> = {};
  const step = async (name: string): Promise<void> => {
    const { promise, resolve } = Promise.withResolvers<Launch>();
    next = resolve;
    await write(handle, JSON.stringify({ ...found, next: name }));
    const { targetURL, files } = await promise;
    found[name] = [placeOf(targetURL), ...files.map((file) => file.name)];
  };
  await step('link');
  await step('plain');
  await step('files');
  sessionStorage.setItem(FOUND, JSON.stringify({ ...found, address: placeOf(location.href) }));
  location.reload();
}
export async function afterReload(handle: Handle): Promise<void> {
  const found = JSON.parse(sessionStorage.getItem(FOUND) ?? '{}') as object;
  await write(handle, JSON.stringify({ ...found, next: 'end' }));
  window.close();
}

/** The link of a service on which the person signs in comes to the page that waits for it, and opens no other window. */
export async function signsIn(handle: Handle): Promise<void> {
  const refused = await signInAt(SERVICE, 'other://signed-in').catch((error: unknown) =>
    error instanceof Error ? error.name : error,
  );
  const first = signInAt(SERVICE, BACK);
  const second = signInAt(SERVICE, BACK);
  const closed = (await first) ?? 'closed';
  await write(handle, JSON.stringify({ next: 'link' }));
  const link = await second;
  await write(handle, JSON.stringify({ refused, closed, link, next: 'end' }));
  window.close();
}

/** The link opens another window, which tells this one of it. */
export async function withLink(handle: Handle): Promise<void> {
  await write(handle, JSON.stringify({ next: 'link' }));
  // oxlint-disable-next-line no-restricted-syntax -- ほかのウィンドウが書くまで待つ
  while (localStorage.getItem(LINK) === null) {
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await pause();
  }
  // Somebody else has written into the file, so the person is asked first. Here they say no, and then yes
  let asked = 0;
  const say = (answer: boolean): void => {
    globalThis.confirm = () => {
      asked += 1;
      return answer;
    };
  };
  say(false);
  let failed = 'nothing';
  try {
    await write(handle, 'this must not be there');
  } catch (error) {
    failed = (error as Error).name;
  }
  say(true);
  const link = localStorage.getItem(LINK);
  await write(handle, JSON.stringify({ link, asked, failed, next: 'end' }));
  localStorage.removeItem(LINK);
  window.close();
}
export function showLink(): void {
  localStorage.setItem(LINK, new URLSearchParams(location.search).get('link') ?? '');
  window.close();
}
