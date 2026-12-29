/** 全部の機能を入れたアプリで、組み合わせたとき */
import { expect, test, type Page } from '@playwright/test';

import type { FinishOptions } from '../src/finish';
import { controlled, lookAndChange, ready } from './page';
import { build, serve, type Site } from './site';

const options: FinishOptions = {
  keep: { '/api/*': { how: 'stale-while-revalidate', signedIn: true } },
  visited: [{ path: '/me/*', signedIn: true }],
  resend: ['/api/messages'],
};
const own = { 'cache-control': 'private' };

let site: Site;
let got: string[];
/** サーバーに届いた GET */
let came: string[];
let slow: number;
let signedIn: boolean;
test.beforeEach(async ({ page }) => {
  site = await serve(await build('v1', options));
  got = [];
  came = [];
  slow = 0;
  signedIn = true;
  site.api = async ({ method, path, body }) => {
    if (!path.startsWith('/api/')) return undefined;
    if (method === 'GET') came.push(path);
    else got.push(body);
    const answer = signedIn ? { body: '本人の返事', headers: own } : { status: 401, body: '' };
    await new Promise((resolve) => {
      setTimeout(resolve, slow);
    });
    return answer;
  };
  site.server = (path) =>
    signedIn && path.startsWith('/me/')
      ? {
          headers: own,
          body: '<h1>本人のページ</h1><input><script type="module" src="/app.js"></script>',
        }
      : undefined;
  await page.goto(site.url);
  await controlled(page);
});
test.afterEach(() => {
  site.close();
});

const send = (page: Page, body: string): Promise<number> =>
  page.evaluate(async (text) => {
    const { status } = await fetch('/api/messages', { method: 'POST', body: text });
    return status;
  }, body);
const ask = (page: Page, path: string): Promise<string> =>
  page.evaluate(async (url) => {
    const answer = await fetch(url);
    return answer.text();
  }, path);
/** 端末に残っている、利用者の中身 */
const personal = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    const names = await caches.keys();
    const all = await Promise.all(
      names
        .filter((name) => name.includes(':data:'))
        .map(async (name) => {
          const cache = await caches.open(name);
          const keys = await cache.keys();
          return keys.map(({ url }) => `${name.split(':data:')[1] ?? ''} ${new URL(url).pathname}`);
        }),
    );
    return all.flat();
  });

test('つながらない間に書いたものは、新しい版が来ても残り、1 回ずつ届く', async ({ page }) => {
  await page.locator('input').fill('書きかけ');
  const { folder } = site;
  site.folder = undefined;
  expect(await send(page, '1')).toBe(202);
  expect(await send(page, '2')).toBe(202);
  site.folder = folder;
  site.folder = await build('v2', options);
  await lookAndChange(page);
  await ready(page);
  await expect(page.locator('input')).toHaveValue('書きかけ');
  expect(await page.evaluate(() => version)).toBe('v1');
  await page.evaluate(() => okeru.outbox().send());
  await expect.poll(() => got).toEqual(['1', '2']);
  await expect.poll(() => page.evaluate(() => okeru.outbox().get().length)).toBe(0);
  await page.evaluate(() => {
    pwa.update();
  });
  await page.waitForFunction(() => globalThis.version === 'v2');
  expect(got).toEqual(['1', '2']);
});

test('ログアウトすると、来る途中の返事も、もう 1 つのタブの分も、端末に残らない', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await other.goto(`${site.url}me/1`);
  await page.goto(`${site.url}me/2`);
  await page.evaluate(() => fetch('/api/a'));
  await expect.poll(() => personal(page)).toContain('pages /me/2');
  await expect.poll(() => personal(page)).toContain('keep:/api/* /api/a');
  // 新しい版に切り替わったあと、古い版の画面からログアウトする
  site.folder = await build('v2', options);
  await lookAndChange(page);
  slow = 600;
  const coming = [ask(page, '/api/late'), ask(other, '/api/late2')];
  // 本人として届いてから、ログアウトする。CI の機械が遅いと、届くまでに時間がかかる
  await expect.poll(() => came).toEqual(expect.arrayContaining(['/api/late', '/api/late2']));
  // サーバーでのログアウトが先。まだ開いている画面が、また残されないように
  signedIn = false;
  await page.evaluate(() => pwa.forget());
  expect(await personal(page)).toEqual([]);
  expect(await Promise.all(coming)).toEqual(['本人の返事', '本人の返事']);
  await page.waitForTimeout(500);
  expect(await personal(page)).toEqual([]);
  site.folder = undefined;
  await other.goto(`${site.url}me/1`);
  await expect(other.locator('h1')).not.toHaveText('本人のページ');
});
