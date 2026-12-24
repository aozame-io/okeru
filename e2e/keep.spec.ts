import { expect, test, type Page } from '@playwright/test';

import type { FinishOptions } from '../src/finish';
import { controlled } from './page';
import { build, serve, type Site } from './site';

const sites: Site[] = [];
test.afterEach(() => {
  for (const site of sites.splice(0)) site.close();
});

/** API が、来た回数を数えて返すアプリ */
async function open(page: Page, options: FinishOptions): Promise<Site> {
  const site = await serve(await build('v1', options));
  sites.push(site);
  let count = 0;
  site.api = ({ path }) => {
    if (!path.startsWith('/api/')) return undefined;
    count += 1;
    const secret = path.startsWith('/api/secret') ? { 'cache-control': 'no-store' } : {};
    return { body: String(count), headers: { 'content-type': 'text/plain', ...secret } };
  };
  await page.goto(site.url);
  await controlled(page);
  return site;
}

type Init = { headers?: Record<string, string>; cache?: RequestCache };
const get = (page: Page, path: string, init: Init = {}): Promise<string> =>
  page.evaluate(
    async ([url, how]) => {
      try {
        const answer = await fetch(url, how);
        return await answer.text();
      } catch {
        return 'つながらない';
      }
    },
    [path, init] as const,
  );

test('network-first: つながるときは新しい返事、つながらないときは残した返事', async ({ page }) => {
  const site = await open(page, { keep: { '/api/*': 'network-first' } });
  expect(await get(page, '/api/a?q=1')).toBe('1');
  expect(await get(page, '/api/a?q=1')).toBe('2');
  expect(await get(page, '/api/secret')).toBe('3');
  expect(await get(page, '/api/own', { headers: { authorization: 'Bearer x' } })).toBe('4');
  site.folder = undefined;
  await expect.poll(() => get(page, '/api/a?q=1')).toBe('2');
  // クエリが違えば別の返事
  expect(await get(page, '/api/a?q=2')).toBe('つながらない');
  // no-store と、ログインした人への返事は残らない
  expect(await get(page, '/api/secret')).toBe('つながらない');
  expect(await get(page, '/api/own', { headers: { authorization: 'Bearer x' } })).toBe(
    'つながらない',
  );
});

test('network-first: 遅いときは待ちきらずに残した返事を出し、変わっていたら知らせる', async ({
  page,
}) => {
  const site = await open(page, {
    keep: { '/api/*': { how: 'network-first', seconds: 0.2, signedIn: true } },
  });
  const signed = { headers: { authorization: 'Bearer x' } };
  expect(await get(page, '/api/a', signed)).toBe('1');
  site.api = async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 800);
    });
    return { body: 'おそい' };
  };
  await page.evaluate(() => {
    Object.assign(globalThis, {
      changed: new Promise((resolve) => {
        okeru.onChanged(resolve);
      }),
    });
  });
  expect(await get(page, '/api/a', signed)).toBe('1');
  expect(await page.evaluate(() => (globalThis as unknown as { changed: string }).changed)).toBe(
    `${site.url}api/a`,
  );
  site.folder = undefined;
  expect(await get(page, '/api/a', signed)).toBe('おそい');
});

test('stale-while-revalidate: 残した返事をすぐ出して、次のために新しくする', async ({ page }) => {
  await open(page, { keep: { '/api/*': 'stale-while-revalidate' } });
  expect(await get(page, '/api/a')).toBe('1');
  await expect.poll(() => get(page, '/api/a')).not.toBe('1');
});

test('cache-first: 取り直さない。reload を付けたら取り直す', async ({ page }) => {
  await open(page, { keep: { '/api/*': { how: 'cache-first', entries: 2 } } });
  expect(await get(page, '/api/a')).toBe('1');
  await expect
    .poll(() => page.evaluate(async () => (await caches.match('/api/a')) !== undefined))
    .toBe(true);
  expect(await get(page, '/api/a')).toBe('1');
  expect(await get(page, '/api/a', { cache: 'reload' })).toBe('2');
  await expect.poll(() => get(page, '/api/a')).toBe('2');
  // 2 件までなので、3 件目で最初のものが消える
  await get(page, '/api/b');
  await get(page, '/api/c');
  await expect
    .poll(() => page.evaluate(async () => (await caches.match('/api/a')) === undefined))
    .toBe(true);
});

test('中身を見せてくれない別のサイトの画像も、つながらないときに出る', async ({ page }) => {
  const other = await serve(await build('other'));
  sites.push(other);
  await open(page, { keep: { [`${other.url}*`]: 'cache-first' } });
  const load = (): Promise<string> =>
    page.evaluate(
      (src) =>
        new Promise((resolve) => {
          const image = new Image();
          image.addEventListener('load', () => {
            resolve('出た');
          });
          image.addEventListener('error', () => {
            resolve('出ない');
          });
          // 画面が覚えている画像を使わせない
          image.src = `${src}#${String(Math.random())}`;
        }),
      `${other.url}icon-192.png`,
    );
  expect(await load()).toBe('出た');
  await expect
    .poll(() =>
      page.evaluate(
        async (url) => (await caches.match(url)) !== undefined,
        `${other.url}icon-192.png`,
      ),
    )
    .toBe(true);
  other.folder = undefined;
  await page.reload();
  expect(await load()).toBe('出た');
});

test('どちらも無いときは orElse のファイルを出し、別のサイトの画像も残す', async ({ page }) => {
  const other = await serve(await build('other'));
  sites.push(other);
  other.api = () => ({ body: 'え', headers: { 'access-control-allow-origin': '*' } });
  const site = await open(page, {
    keep: {
      [`${other.url}*`]: 'cache-first',
      '/pictures/*': { how: 'network-first', orElse: 'same.txt' },
    },
  });
  expect(await get(page, `${other.url}a.png`)).toBe('え');
  await expect
    .poll(() =>
      page.evaluate(async (url) => (await caches.match(url)) !== undefined, `${other.url}a.png`),
    )
    .toBe(true);
  other.folder = undefined;
  site.folder = undefined;
  expect(await get(page, `${other.url}a.png`)).toBe('え');
  expect(await get(page, '/pictures/x.png')).toBe('the same in every version');
});
