/** 調べるための一時的なもの */
import { test } from '@playwright/test';

import { controlled } from './page';
import { build, serve } from './site';

(
  [
    ['先読みあり', '切る', true, false],
    ['先読みあり', '閉じる', true, true],
    ['先読みなし', '切る', false, false],
    ['先読みなし', '閉じる', false, true],
  ] as const
).forEach(([a, b, preload, close]) => {
  test(`${a} ${b}`, async ({ page, browserName }) => {
    const site = await serve(
      await build('v1', { offline: 'about/index.html', leaveOut: (path) => path === 'index.html' }),
    );
    await page.goto(site.url);
    await controlled(page);
    const before = await page.evaluate(async (on) => {
      const found = await navigator.serviceWorker.ready;
      const { navigationPreload } = found;
      if (!on) await navigationPreload.disable();
      return navigationPreload.getState();
    }, preload);
    await page.waitForTimeout(500);
    if (close) site.close();
    else site.folder = undefined;
    const results: string[] = [];
    // oxlint-disable-next-line no-restricted-syntax -- 一時的
    for (const how of ['goto', 'link', 'goto2']) {
      let failed = '';
      try {
        const to = `${site.url}never-seen-${how}`;
        await (how === 'link'
          ? page.evaluate((href) => {
              location.href = href;
            }, to)
          : page.goto(to));
      } catch (error) {
        failed = String(error).split('\n')[0] ?? '';
      }
      await page.waitForTimeout(700);
      const seen = await page
        .evaluate(() => `${location.href} ${document.body.textContent.trim().slice(0, 80)}`)
        .catch(String);
      results.push(`${how}: [${failed}] ${seen}`);
    }
    console.warn(
      `PROBE ${browserName} ${a} ${b} ${JSON.stringify(before)}\n  ${results.join('\n  ')}`,
    );
    if (!close) site.close();
  });
});
