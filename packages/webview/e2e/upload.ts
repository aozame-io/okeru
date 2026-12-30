/**
 * Chooses files in the page of the app, and takes some to it with the mouse, and sends them to a server, as the page of a web app
 * does: `mise run test:window -- upload`.
 */
import { join } from 'node:path';

import { goThrough, hands, picture, untilTaken } from './with/hands';
import { found, make } from './with/made';

/** The addresses that a page in a window has. A server has to let them in. */
const ORIGINS = new Set(['app://localhost', 'http://app.localhost']);
const origins = new Set<string>();
const server = Bun.serve({
  port: 0,
  maxRequestBodySize: 64 * 1024 * 1024,
  async fetch(request) {
    const origin = request.headers.get('origin') ?? '';
    origins.add(origin);
    const headers = ORIGINS.has(origin) ? { 'access-control-allow-origin': origin } : {};
    if (request.method !== 'POST') return new Response(null, { headers });
    const form = await request.formData();
    const files = form.getAll('files').filter((file) => file instanceof File);
    const said = await Promise.all(
      files.map(async (file) => {
        const bytes = await file.bytes();
        return `${file.name} ${Bun.hash(bytes).toString(36)}`;
      }),
    );
    return Response.json([form.get('note'), ...said.toSorted()], { headers });
  },
});

const address = `http://localhost:${String(server.port)}`;
await using made = await make([], {}, {}, () => ['--connect', address]);
const { folder, kept, open } = made;
const said = join(folder, 'upload.txt');
const bytes = new Uint8Array(100_000).map((_, at) => at * 7);
const all = join(folder, 'all');
const files = ['写真.png', 'b c.txt'].map((name) => join(all, name));
const [first = ''] = files;
await Promise.all([
  Bun.write(said, `${address}/upload`),
  Bun.write(first, bytes),
  Bun.write(join(all, 'b c.txt'), 'text'),
  // Beside the small window that the files are taken from
  Bun.write(
    join(kept, 'window.json'),
    JSON.stringify({ width: 640, height: 480, at: [400, 200], maximized: false }),
  ),
]);

const drop = async (x: string): Promise<void> => console.error(await hands.drag([x, '450'], files));
open(said);
await goThrough(said, [
  [
    'one',
    async (isWaiting) => {
      await hands.press('a');
      await Bun.sleep(3000);
      await hands.choose(first, isWaiting);
    },
  ],
  [
    'several',
    async (isWaiting) => {
      await hands.press('a');
      await Bun.sleep(3000);
      await hands.chooseAll(all, isWaiting);
    },
  ],
  ['zone', async (isWaiting) => untilTaken(isWaiting, () => drop('550'))],
  ['field', async (isWaiting) => untilTaken(isWaiting, () => drop('900'))],
]);
const hash = (content: string | Uint8Array): string => Bun.hash(content).toString(36);
const [one, other] = [`写真.png ${hash(bytes)}`, `b c.txt ${hash('text')}`];
const large = `large.bin ${hash(new Uint8Array(32 * 1024 * 1024).fill(7))}`;
const expected = {
  one: ['よろしく', one],
  several: ['よろしく', other, one],
  zone: [null, ['よろしく', other, one], true],
  field: ['よろしく', other, one],
  large: [[null, large], true],
  next: 'end',
};
try {
  const last = await found(
    said,
    (what): what is typeof expected => 'next' in what && what.next === 'end',
  );
  if (Bun.deepEquals(last, expected))
    console.error(`okeru-webview: files are sent from ${[...origins].join(' ')}`);
  else {
    console.error(Bun.inspect({ last, expected }, { depth: 9 }));
    process.exitCode = 1;
  }
} catch (error) {
  await picture('upload');
  throw error;
} finally {
  await server.stop(true);
}
