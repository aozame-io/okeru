/** What goes and comes in pieces, a part of `fetch.ts`: whoever is slow makes the other wait, and nobody holds all of it. */
import { once } from 'node:events';
import { createServer, type Socket } from 'node:net';

import type { appFetch as AppFetch } from '../../src/inPage';
import type { Page } from '../../src/test';

declare const appFetch: typeof AppFetch;
declare const reading: ReadableStreamDefaultReader<Uint8Array>;
declare const sending: {
  pulled: number;
  why: string;
  stop: AbortController;
  said: Promise<string>;
};

const MB = 1024 * 1024;
/** More than what stands in between holds, and much less than there is. */
const HELD = 64;
const isWindows = process.platform === 'win32';
/** What is sent to see whether it is kept. */
const LARGE = isWindows ? 1200 : 400;
/** Chromium keeps up to about 600 MB of a form until it tidies up, and no more of one of 3000 MB. */
const KEPT = isWindows ? 900 : 200;

/** How much went over the wire of the last request, and whether the other side has broken off. */
const wire = { mb: 0, isGone: false };
let last: Socket | undefined;

function give(socket: Socket): void {
  const piece = new Uint8Array(MB).fill(7);
  const next = (): void => {
    wire.mb += 1;
    if (socket.write(piece)) setImmediate(next);
    else socket.once('drain', next);
  };
  socket.write('HTTP/1.1 200 OK\r\nContent-Type: a/b\r\nTransfer-Encoding: identity\r\n\r\n');
  next();
}
/** Without the functions for HTTP, which take more than they are asked for. */
export const slow = createServer((socket) => {
  last = socket;
  Object.assign(wire, { mb: 0, isGone: false });
  let head = '';
  let left = 0;
  socket.on('error', () => undefined);
  socket.on('close', () => {
    wire.isGone = true;
  });
  const take = (length: number): void => {
    wire.mb += length / MB;
    left -= length;
    if (left === 0) socket.end('HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok');
  };
  socket.on('data', (bytes) => {
    if (left > 0) {
      take(bytes.length);
      return;
    }
    head += bytes.toString('latin1');
    const [about, rest] = head.split('\r\n\r\n');
    if (rest === undefined || about === undefined) return;
    if (about.startsWith('GET')) {
      give(socket);
      return;
    }
    left = Number(/content-length: (?<length>\d+)/iu.exec(about)?.groups?.['length'] ?? Infinity);
    if (about.startsWith('POST /waits')) socket.pause();
    take(rest.length);
  });
});
slow.listen(0, '127.0.0.1');
await once(slow, 'listening');
const place = slow.address();
export const slowPort = typeof place === 'object' && place !== null ? place.port : 0;

/** Of the app and its web view, in MB. On a Mac that is no child of the app, so this goes by the names. */
async function memory(): Promise<number> {
  if (process.platform === 'win32') {
    const all =
      await Bun.$`powershell -NoProfile -Command "(Get-Process talks,msedgewebview2 -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum"`.text();
    return Number(all) / MB;
  }
  const all = await Bun.$`ps -axo rss=,comm=`.text();
  return all
    .split('\n')
    .filter((line) => /webkit|talks/iu.test(line))
    .reduce((sum, line) => sum + Number.parseInt(line, 10) / 1024, 0);
}
/** The most that there was more than before while this ran. */
async function growth(task: () => Promise<unknown>): Promise<number> {
  const before = await memory();
  let most = before;
  let isOver = false;
  const look = async (): Promise<void> => {
    most = Math.max(most, await memory());
    if (isOver) return;
    await Bun.sleep(100);
    await look();
  };
  const looking = look();
  await task();
  isOver = true;
  await looking;
  return most - before;
}

export async function streams(
  page: Page,
  friend: string,
  same: (what: string, is: unknown, wanted: unknown) => void,
): Promise<void> {
  const at = `http://127.0.0.1:${String(slowPort)}`;
  await page.evaluate(async (url: string) => {
    const answer = await appFetch(url);
    const reader = answer.body?.getReader();
    await reader?.read();
    Object.assign(globalThis, { reading: reader });
  }, at);
  await Bun.sleep(2000);
  same(
    `the server waits for a page that does not read: ${String(wire.mb)} MB`,
    wire.mb < HELD,
    true,
  );
  await page.evaluate(() => reading.cancel());
  await Bun.sleep(1000);
  same('the server hears that the page wants no more', wire.isGone, true);

  await page.evaluate((url: string) => {
    const now = { pulled: 0, why: '', stop: new AbortController(), said: Promise.resolve('') };
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        now.pulled += 1;
        controller.enqueue(new Uint8Array(1024 * 1024));
      },
      cancel(why) {
        now.why = String(why);
      },
    });
    now.said = appFetch(`${url}/waits`, { method: 'POST', body, signal: now.stop.signal }).then(
      () => 'an answer',
      String,
    );
    Object.assign(globalThis, { sending: now });
  }, at);
  await Bun.sleep(2000);
  const pulled = await page.evaluate(() => sending.pulled);
  same(`the page waits for a server that does not read: ${String(pulled)} MB`, pulled < HELD, true);
  same(
    'what is sent stops too',
    await page.evaluate(async () => {
      sending.stop.abort('enough');
      const said = await sending.said;
      // The piece that is on its way comes first
      await new Promise((resolve) => {
        setTimeout(resolve, 500);
      });
      return [said, sending.why];
    }),
    ['enough', 'enough'],
  );
  last?.resume();
  await Bun.sleep(1000);
  same('the server hears that the page sends no more', wire.isGone, true);

  same(
    'a form is what the web view makes of it',
    await page.evaluate(async (url: string) => {
      const form = new FormData();
      form.append('a "name"\n', 'one\ntwo\r\nthree\r');
      form.append('files', new File(['milk\n'], '写"真.txt', { type: 'text/plain' }));
      form.append('files', new Blob(['\r\n--']));
      const answer = await appFetch(url, { method: 'POST', body: form });
      const { body, type } = (await answer.json()) as { body: string; type: string };
      const usual = new Response(form);
      const text = (whole: string, about: string | null): string =>
        whole.replaceAll(about?.split('boundary=')[1] ?? '?', '');
      return text(body, type) === text(await usual.text(), usual.headers.get('content-type'));
    }, `${friend}/told`),
    true,
  );

  await page.evaluate((count: number) => {
    const piece = new Blob([new Uint8Array(1024 * 1024).fill(7)]);
    const file = new File(
      Array.from({ length: count }, () => piece),
      'large',
    );
    Object.assign(globalThis, { large: file });
  }, LARGE);
  await Bun.sleep(1000);
  const send = (how: string) => (): Promise<string> =>
    page.evaluate(
      async (url: string, kind: string) => {
        const { large } = globalThis as unknown as { large: File };
        const form = new FormData();
        form.append('large', large);
        const body = { file: large, form }[kind] ?? null;
        const answer = await appFetch(url, { method: 'POST', body });
        return answer.text();
      },
      `${at}/takes`,
      how,
    );
  await ['file', 'form'].reduce(async (before, how) => {
    await before;
    const more = Math.round(await growth(send(how)));
    same(
      `${String(LARGE)} MB leave without staying in memory (${how}): ${String(more)} MB more`,
      [wire.mb >= LARGE, more < KEPT],
      [true, true],
    );
  }, Promise.resolve());
}
