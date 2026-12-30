/**
 * What a page may load from other sites (`connect`), and what those get of the app, in a real window: `mise run test:outside`.
 */
import { chmod, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import type { open as Open } from '../src/test';
import type { Page } from '../src/test/page';
import { type Made, make } from './made';
import { loadAll, meet, type Own, type Results, useOwn } from './outsideTasks';
import { ORIGIN, site } from './stranger';

const isLinux = process.platform === 'linux';
const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};

/** What stands in for the browser writes down where it was sent. */
async function browser({
  folder,
}: Made): Promise<{ PATH?: string; visited: () => Promise<string[]> }> {
  if (!isLinux) return { visited: () => Promise.resolve([]) };
  const [bin, file] = [join(folder, 'bin'), join(folder, 'visited')];
  await mkdir(bin);
  await Bun.write(join(bin, 'xdg-open'), `#!/bin/sh\necho "$1" >> '${file}'\n`);
  await chmod(join(bin, 'xdg-open'), 0o755);
  await Bun.write(file, '');
  return {
    PATH: `${bin}:${process.env['PATH'] ?? ''}`,
    async visited() {
      const text = await Bun.file(file).text();
      return text.split('\n').filter((line) => line !== '');
    },
  };
}

const ALL = [
  'background',
  'beacon',
  'fetch',
  'frame',
  'import',
  'picture',
  'script',
  'socket',
  'style',
  'window',
  'within',
  'worker',
];

type Tried = {
  readonly page: Page;
  readonly asked: readonly (readonly string[])[];
  readonly addresses: readonly [string, string];
  readonly visited: () => Promise<string[]>;
};
/** An app that may connect to what `connect` says of two other sites. */
async function during(
  connect: (sites: readonly [string, string]) => readonly string[],
  allow: readonly string[],
  attempt: (tried: Tried) => Promise<void>,
): Promise<void> {
  using one = site();
  using other = site();
  const addresses = [one.address, other.address] as const;
  await using made = await make(allow, {}, {}, () =>
    connect(addresses).map((address) => `--connect=${address}`),
  );
  const { visited, ...env } = await browser(made);
  const { open } = (await import(
    join(made.folder, 'node_modules/@okeru/webview/dist/test.js')
  )) as { open: typeof Open };
  await using app = await open({ app: made.app, env });
  await attempt({ page: await app.window(), asked: [one.asked, other.asked], addresses, visited });
}
const names = (asked: readonly string[] | undefined): string[] =>
  [...new Set(asked)].filter((name) => name !== 'favicon.ico').toSorted();
const NOTHING = {
  fetched: 'TypeError',
  worker: 'TypeError',
  connected: 'error',
  told: 1,
  script: false,
};
const FETCHED = { fetched: 'hello', worker: 'hello', connected: 'open', told: 0, script: true };

await Promise.all([
  during(
    () => [],
    [],
    async ({ page, asked: [asked], addresses: [address] }) => {
      same('the app has all of its own', await page.evaluate(useOwn), {
        picture: true,
        data: true,
        blob: true,
        evaluated: 2,
        reads: 'read',
        writes: 'from the frame',
        letters: 'abcdefghijklmnopqrstuvwxyz',
        functions: false,
      });
      const { byWindow, ...said } = await page.evaluate(loadAll, address);
      same('by itself it connects to nobody', said, NOTHING);
      same('nor by way of the window', byWindow, 'NotAllowedError');
      same('and nobody was asked', names(asked), []);
    },
  ),
  during(
    ([one]) => [one],
    ['clipboard', 'microphone=To hear', 'location=To find', 'notifications'],
    async ({ page, asked: [asked, others], addresses: [address, other], visited }) => {
      same('it connects to who is named', await page.evaluate(loadAll, address), {
        ...FETCHED,
        byWindow: 'hello',
      });
      same('with all that a page has', names(asked), ALL);
      const { byWindow, ...said } = await page.evaluate(loadAll, other);
      same('and to nobody else', [said, byWindow, names(others)], [NOTHING, 'NotAllowedError', []]);
      const { echo, got, still } = await page.evaluate(meet, address);
      const { windows, microphone, place, clipboard, ...rest } = got as Results;
      console.error(Bun.inspect({ microphone, place, clipboard }));
      same('they speak with one another', echo, 'milk');
      same('the page stays', still, `${ORIGIN}/`);
      same('a stranger gets nothing of the app', rest, {
        functions: [],
        document: 'SecurityError',
        script: 'SecurityError',
        file: 'TypeError',
        window: 'TypeError',
        paste: '',
        notices: false,
        dialog: false,
        'own window': true,
        away: 'SecurityError',
      });
      same('and is as in a browser', windows, [true, true, true]);
      const all = await page.evaluate(() =>
        (globalThis as unknown as Own).okeruWindow.appWindows(),
      );
      same('also no window of the app', all.length, 1);
      await Bun.sleep(1000);
      same('nor the browser', [names(asked), await visited()], [ALL, []]);
      if (!isLinux) return;
      await page.evaluate((to: string) => {
        location.href = `${to}/away`;
      }, other);
      await Bun.sleep(500);
      same('the page itself still sends a person there', await visited(), [`${other}/away`]);
    },
  ),
  during(
    () => ['all'],
    [],
    async ({ page, asked: [asked], addresses: [address] }) => {
      const { byWindow, ...said } = await page.evaluate(loadAll, address);
      same('an app that may go anywhere does', said, FETCHED);
      same('but its window does not go home', byWindow, 'NotAllowedError');
      same(
        'and all have been asked',
        names(asked),
        ALL.filter((name) => name !== 'window'),
      );
    },
  ),
]);

if (problems.length > 0) {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
