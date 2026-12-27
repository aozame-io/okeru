/** サーバーが描くページを、一度見たあとオフラインで開く */
import { expect, test, type Page } from '@playwright/test';

import { controlled, lookAndChange } from './page';
import { build, serve, type Site } from './site';

let site: Site;
let headers: Record<string, string>;
let name = '';
const visited = ['/articles/*', { path: '/me/*', signedIn: true }];

test.beforeEach(async () => {
  site = await serve(await build('v1', { visited }));
  headers = {};
  name = 'first';
  site.server = (path) =>
    /^\/(?:articles|me|other)\//u.test(path)
      ? {
          headers,
          body: `<h1>${path} ${name}</h1><script type="module" src="/app.js"></script>`,
        }
      : undefined;
});
test.afterEach(() => {
  site.close();
});

const kept = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    const names = await caches.keys();
    const pages = names.find((key) => key.endsWith(':data:pages'));
    if (pages === undefined) return [];
    const cache = await caches.open(pages);
    const requests = await cache.keys();
    return requests.map(({ url }) => new URL(url).pathname);
  });
const start = async (page: Page): Promise<void> => {
  await page.goto(site.url);
  await controlled(page);
};

test('選んだページは、一度見ればつながらなくても開け、いつの写しかが分かる', async ({ page }) => {
  await start(page);
  await page.goto(`${site.url}articles/1`);
  await page.goto(`${site.url}other/1`);
  expect(await kept(page)).toEqual(['/articles/1']);
  site.folder = undefined;
  await page.goto(`${site.url}articles/1`);
  await expect(page.locator('h1')).toHaveText('/articles/1 first');
  await page.waitForFunction(() => pwa.get().copied instanceof Date);
  // 選んでいないページは、これまでどおり代わりのページ
  await page.goto(`${site.url}other/1`);
  await expect(page.locator('h1')).toHaveText('v1');
  expect(await page.evaluate(() => pwa.get().copied)).toBeUndefined();
});

test('つながっていれば、いつも新しいものが出る', async ({ page }) => {
  await start(page);
  await page.goto(`${site.url}articles/1`);
  name = 'second';
  await page.goto(`${site.url}articles/1`);
  await expect(page.locator('h1')).toHaveText('/articles/1 second');
  expect(await page.evaluate(() => pwa.get().copied)).toBeUndefined();
});

test('本人だけのページは、signedIn と書いたものだけ残り、ログアウトで消える', async ({ page }) => {
  await start(page);
  headers = { 'cache-control': 'private' };
  await page.goto(`${site.url}articles/1`);
  await page.goto(`${site.url}me/1`);
  await expect.poll(() => kept(page)).toEqual(['/me/1']);
  headers = { 'cache-control': 'no-store' };
  await page.goto(`${site.url}me/2`);
  expect(await kept(page)).toEqual(['/me/1']);
  await page.evaluate(() => pwa.forget());
  expect(await kept(page)).toEqual([]);
});

test('ページが無くなったら、残した写しも消える', async ({ page }) => {
  await start(page);
  await page.goto(`${site.url}articles/1`);
  await expect.poll(() => kept(page)).toEqual(['/articles/1']);
  site.server = () => undefined;
  await page.goto(`${site.url}articles/1`);
  await expect.poll(() => kept(page)).toEqual([]);
});

test('最初に開いた画面も、読み込まずに移った画面も残る', async ({ page }) => {
  await page.goto(`${site.url}articles/1`);
  await controlled(page);
  await expect.poll(() => kept(page)).toEqual(['/articles/1']);
  await page.evaluate(() => {
    history.pushState({}, '', '/articles/2');
  });
  await expect.poll(() => kept(page)).toContain('/articles/2');
});

test('新しい版が出てサーバーから古いファイルが消えても、見たときのファイルで開ける', async ({
  page,
}) => {
  await start(page);
  await page.goto(`${site.url}articles/1`);
  const files = (): Promise<boolean> =>
    page.evaluate(async () => (await caches.match('/late-v1.js')) !== undefined);
  await page.evaluate(() => late());
  await page.evaluate(() => {
    history.pushState({}, '', '/articles/1#read');
  });
  await page.waitForTimeout(1500);
  // oxlint-disable-next-line no-restricted-syntax -- 1 つの画面で、版を順に上げる
  for (const next of ['v2', 'v3']) {
    site.folder = await build(next, { visited });
    await lookAndChange(page);
    await page.goto(site.url);
  }
  expect(await files()).toBe(true);
  site.folder = undefined;
  await page.goto(`${site.url}articles/1`);
  await page.waitForFunction(() => globalThis.version === 'v1');
  expect(await page.evaluate(() => late())).toBe('late v1');
});

test('もう一度開いてすぐつながらなくなっても、見た目のファイルは残っている', async ({ page }) => {
  await start(page);
  await page.goto(`${site.url}articles/1`);
  const files = (): Promise<number> =>
    page.evaluate(async () => {
      const names = await caches.keys();
      const found = names.find((key) => key.endsWith(':data:files'));
      if (found === undefined) return 0;
      const cache = await caches.open(found);
      const all = await cache.keys();
      return all.length;
    });
  await expect.poll(files).toBeGreaterThan(0);
  const before = await files();
  // 画面からの知らせ（読み終わって 1 秒後）が来る前
  await page.goto(`${site.url}articles/1`);
  await page.waitForTimeout(400);
  expect(await files()).toBe(before);
});
