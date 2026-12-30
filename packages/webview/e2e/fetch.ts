/**
 * Speaks from the page of a real window with servers that let no other site in: `mise run test:window -- fetch`. `appFetch()` has to be as
 * `fetch()` is, and to reach nothing that the app has not named.
 */
import { dirname, join } from 'node:path';

import type { appFetch as AppFetch } from '../src/inPage';
import type { open as Open } from '../src/test';
import { limits } from './with/limits';
import { make } from './with/made';
import { cookies, friend, gone, stranger, strangers, TEN } from './with/servers';
import { slow, slowPort, streams } from './with/streams';

declare const appFetch: typeof AppFetch;

await using made = await make();
const { folder, cli } = made;
await Promise.all([
  Bun.build({
    entrypoints: [join(import.meta.dir, 'sample/fetch.ts')],
    outdir: join(folder, 'talks'),
  }),
  Bun.write(
    join(folder, 'talks/index.html'),
    '<!doctype html><title>Talks</title><script type="module" src="/fetch.js"></script>',
  ),
  Bun.write(join(folder, 'talks/manifest.json'), '{ "name": "Talks" }'),
]);
const port = String(friend.port);
const app = await cli(
  'talks',
  '--id=io.example.talks',
  '--out=talks-app',
  `--connect=http://127.0.0.1:${port}`,
  `--connect=http://127.0.0.1:${String(slowPort)}`,
  '--connect=https://*',
  '--connect=https://localhost:*',
);
const silent = await cli('talks', '--id', 'io.example.silent', '--out', 'silent-app');
const { open } = (await import(join(folder, 'node_modules/@okeru/webview/dist/test.js'))) as {
  open: typeof Open;
};

const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};
const at = `http://127.0.0.1:${port}`;

{
  await using opened = await open({ app });
  const page = await opened.window();
  same(
    'the page itself cannot read it',
    await page.evaluate(
      (url: string) =>
        fetch(url).then(
          () => 'read',
          () => 'refused',
        ),
      `${at}/told`,
    ),
    'refused',
  );
  same(
    'it sends and gets what fetch() does',
    await page.evaluate(async (url: string) => {
      const answer = await appFetch(`${url}#part`, {
        method: 'post',
        headers: { 'x-api-key': 'a key', authorization: 'Bearer b' },
        body: new URLSearchParams({ a: 'あ' }),
      });
      return [
        answer.ok,
        answer.status,
        answer.url === url,
        answer.redirected,
        answer.headers.get('content-type'),
        (await answer.clone().json()) as unknown,
        (await answer.json()) as unknown,
      ];
    }, `${at}/told`),
    (() => {
      const told = {
        method: 'POST',
        body: 'a=%E3%81%82',
        length: '11',
        type: 'application/x-www-form-urlencoded;charset=UTF-8',
        key: 'a key',
        login: 'Bearer b',
        origin: null,
        isBrowser: true,
      };
      return [true, 200, true, false, 'application/json;charset=utf-8', told, told];
    })(),
  );
  same(
    'it takes a Request, and gives errors of the server as answers',
    await page.evaluate(async (url: string) => {
      const told = await appFetch(new Request(`${url}/told`, { method: 'PUT', body: 'milk' }));
      const { method, body } = (await told.json()) as { method: string; body: string };
      const missing = await appFetch(new URL(`${url}/missing`));
      const secret = await appFetch(`${url}/secret`);
      const nothing = await appFetch(`${url}/nothing`);
      const head = await appFetch(`${url}/told`, { method: 'HEAD' });
      const own = await appFetch('/manifest.json');
      return [
        [method, body],
        [missing.ok, missing.status, await missing.text()],
        [secret.status, await secret.text()],
        [nothing.status, nothing.body],
        [head.status, await head.text()],
        (await own.json()) as unknown,
      ];
    }, at),
    [
      ['PUT', 'milk'],
      [false, 404, 'not there'],
      [401, 'who are you?'],
      [204, null],
      [200, ''],
      { name: 'Talks' },
    ],
  );
  same(
    'much goes both ways',
    await page.evaluate(
      async (url: string, size: number) => {
        const much = await appFetch(`${url}/much`);
        const bytes = new Uint8Array(await much.arrayBuffer());
        const count = async (body: BodyInit): Promise<unknown> => {
          const answer = await appFetch(`${url}/count`, { method: 'POST', body });
          return answer.json();
        };
        let left = 5;
        const pieces = new ReadableStream<Uint8Array>({
          pull(controller) {
            controller.enqueue(new Uint8Array(size / 5).fill(7));
            left -= 1;
            if (left === 0) controller.close();
          },
        });
        return [
          bytes.length === size && bytes.every((byte) => byte === 7),
          await count(bytes),
          await count(new Blob([bytes])),
          await count(pieces),
        ];
      },
      at,
      TEN,
    ),
    (() => {
      const hash = String(Bun.hash(new Uint8Array(TEN).fill(7)));
      return [
        true,
        [TEN, hash, String(TEN)],
        [TEN, hash, String(TEN)],
        // Nobody knows how much there is before it has ended
        [TEN, hash, null],
      ];
    })(),
  );
  same(
    'nothing is lost while the web view tidies up its memory',
    await page.evaluate(async (url: string) => {
      const lengths = Array.from({ length: 3 }, async () =>
        Array.from({ length: 15 }).reduce<Promise<number>>(async (before) => {
          const length = await before;
          const much = await appFetch(url);
          const { byteLength } = await much.arrayBuffer();
          return length + byteLength;
        }, Promise.resolve(0)),
      );
      return Promise.all(lengths);
    }, `${at}/much`),
    [15 * TEN, 15 * TEN, 15 * TEN],
  );
  same(
    'what is packed comes unpacked',
    await page.evaluate(async (url: string) => {
      const answer = await appFetch(url);
      return answer.text();
    }, `${at}/zipped`),
    'small',
  );
  same(
    'each piece is there as soon as it comes',
    await page.evaluate(async (url: string) => {
      const answer = await appFetch(`${url}/lines`);
      const reader = answer.body?.pipeThrough(new TextDecoderStream()).getReader();
      const first = await reader?.read();
      await appFetch(`${url}/on`);
      const second = await reader?.read();
      const end = await reader?.read();
      return [first?.value, second?.value, end?.done];
    }, at),
    ['data: one\n\n', 'data: two\n\n', true],
  );
  same(
    'it stops when it is told to',
    await page.evaluate(async (url: string) => {
      const failure = async (task: Promise<unknown>): Promise<string> => {
        try {
          await task;
          return 'nothing failed';
        } catch (error) {
          return error instanceof Error ? error.name : String(error);
        }
      };
      const stop = new AbortController();
      const answer = await appFetch(`${url}/endless`, { signal: stop.signal });
      const reader = answer.body?.getReader();
      await reader?.read();
      const next = failure(reader?.read() ?? Promise.resolve());
      stop.abort();
      return [
        await next,
        await failure(appFetch(`${url}/silent`, { signal: AbortSignal.timeout(300) })),
        await failure(appFetch(`${url}/silent`, { signal: AbortSignal.abort('why') })),
      ];
    }, at),
    ['AbortError', 'TimeoutError', 'why'],
  );
  same(
    'the server hears that it has stopped',
    await Promise.race([gone.promise, Bun.sleep(10_000)]),
    true,
  );
  same(
    'cookies are neither kept nor hidden',
    await page.evaluate(async (url: string) => {
      const first = await appFetch(url);
      await appFetch(url);
      await appFetch(url, { headers: { cookie: 'b=2' } });
      return [first.headers.get('set-cookie'), document.cookie];
    }, `${at}/cookies`),
    ['a=1', ''],
  );
  same('no cookie was sent but the one that was said', cookies, [null, null, 'b=2']);

  await limits(page, same);
  await streams(page, at, same);
  same(
    'many at once',
    await page.evaluate(async (url: string) => {
      const answers = Array.from({ length: 100 }, async () => {
        const answer = await appFetch(url);
        return answer.text();
      });
      const texts = await Promise.all(answers);
      return texts.every((text) => text === 'a friend');
    }, at),
    true,
  );
}
{
  await using opened = await open({ app: silent });
  const page = await opened.window();
  same(
    'an app that names nothing gets nothing',
    await page.evaluate(async (address: string) => {
      try {
        await appFetch(address);
        return 'reached';
      } catch (error) {
        return error instanceof Error ? error.name : String(error);
      }
    }, at),
    'NotAllowedError',
  );
}
same('nobody was asked who should not be', strangers, []);

if (problems.length === 0) console.error('okeru-webview: the page reaches what the app has named');
else {
  console.error(`okeru-webview: in ${dirname(app)}`);
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
slow.close();
await Promise.all([friend.stop(true), stranger.stop(true)]);
