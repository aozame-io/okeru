/** next-pwa で公開したアプリを okeru に替えたとき（docs/pwa/moving.md）。ビルドが長いので、Chromium だけで動かす */
import { expect, test } from '@playwright/test';

import { buildApp, start } from './apps';
import { fromNext } from './moving';
import { onlyOurs, taken, useOld } from './movingSteps';

test('next-pwa から', async ({ page }) => {
  const { old, now } = fromNext;
  const [before, after] = await Promise.all([buildApp(old), buildApp(now)]);
  const first = await start(old, before);
  try {
    await useOld(page, first.url);
  } finally {
    await first.stop();
  }
  const { url, stop } = await start(now, after, new URL(first.url).port);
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
