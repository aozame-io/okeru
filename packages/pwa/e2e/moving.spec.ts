/** ほかのライブラリで公開したアプリを okeru に替えたとき、前に開いた人の画面がどうなるか（docs/guide/moving.md） */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { folderOf, start } from './apps';
import { fromNext, fromVite } from './moving';
import { serve } from './site';

const h1 = (page: Page): Promise<string | null> => page.textContent('h1');
const cacheNames = (page: Page): Promise<string[]> => page.evaluate(() => caches.keys());
/** 古いアプリを、オフラインで開けて API の返事も残っている所まで使う */
async function useOld(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.reload();
  expect(await h1(page)).toBe('old');
  await expect.poll(() => cacheNames(page)).toContain('apis');
}
/** 新しいワーカーが受け持つまで待つ */
const taken = (page: Page): Promise<void> =>
  expect
    .poll(() =>
      page.evaluate(async () => {
        const names = await caches.keys();
        const registration = await navigator.serviceWorker.getRegistration();
        // 切り替わる途中は、古いワーカーがまだ active のことがある
        return (
          names.some((name) => name.includes(':build:')) &&
          registration?.installing === null &&
          registration.waiting === null &&
          registration.active?.state === 'activated'
        );
      }),
    )
    .toBe(true);
/** 残っているのが okeru のキャッシュだけ */
const onlyOurs = (page: Page): Promise<void> =>
  expect
    .poll(async () => {
      const names = await cacheNames(page);
      return names.length > 0 && names.every((name) => name.startsWith('okeru:'));
    })
    .toBe(true);

fromVite.forEach(({ name, old, now, at = '', cleanup = false }) => {
  test(`vite-plugin-pwa から（${name}）`, async ({ page, context }) => {
    const site = await serve(join(folderOf(old), 'dist'));
    const pages = await Promise.all(
      [old, now].map((app) => readFile(join(folderOf(app), 'dist/index.html'), 'utf8')),
    );
    let shown = pages[0];
    // 1 ページのアプリを配る所と同じに、/app/ にも index.html を返す
    site.server = (path) => (path === '/app/' ? shown : undefined);
    site.api = ({ path }) => (path === '/api/me' ? { body: 'secret' } : undefined);
    const url = site.url + at;
    await useOld(page, url);
    const open = await context.newPage();
    await open.goto(url);
    await open.evaluate(() => {
      document.title = 'typing';
    });
    site.folder = join(folderOf(now), 'dist');
    [, shown] = pages;
    // 古いワーカーがページを残しているので、1 回目は古いまま
    await page.reload();
    if (!cleanup) {
      await taken(page);
      expect(await h1(page)).toBe('old');
      // 開いたままの画面は、勝手に読み直されない
      expect(await open.title()).toBe('typing');
      await page.reload();
    }
    await expect(page.locator('h1')).toHaveText('new');
    await onlyOurs(page);
    await taken(page);
    site.folder = undefined;
    await page.reload();
    await expect(page.locator('h1')).toHaveText('new');
    site.close();
  });
});

test('next-pwa から', async ({ page }) => {
  const first = await start(fromNext.old, folderOf(fromNext.old));
  try {
    await useOld(page, first.url);
  } finally {
    await first.stop();
  }
  const { url, stop } = await start(fromNext.now, folderOf(fromNext.now), new URL(first.url).port);
  try {
    // ページはサーバーから先に取るので、1 回目から新しい
    await page.goto(url);
    await expect(page.locator('h1')).toHaveText('new');
    await taken(page);
    await page.reload();
    await onlyOurs(page);
  } finally {
    await stop();
  }
  await page.goto(new URL('never-seen', url).href);
  await expect(page.locator('h1')).toHaveText('offline page');
});
