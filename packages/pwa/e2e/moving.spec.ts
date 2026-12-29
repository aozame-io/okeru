/** vite-plugin-pwa で公開したアプリを okeru に替えたとき、前に開いた人の画面がどうなるか（docs/pwa/moving.md） */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { folderOf } from './apps';
import { fromVite } from './moving';
import { h1, onlyOurs, taken, useOld } from './movingSteps';
import { serve } from './site';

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
