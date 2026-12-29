/** 開いたままのページを、期限（within）や自分の処理（reload）で新しくする */
import { expect, type Page, test } from '@playwright/test';

import { controlled, look, lookAndChange, ready } from './page';
import { build, serve, type Site, withOptions } from './site';

let site: Site;
test.beforeEach(async () => {
  site = await serve(await build('v1'));
});
test.afterEach(() => {
  site.close();
});

const until = (page: Page): Promise<number | undefined> =>
  page.evaluate(() => pwa.get().until?.getTime());

test('within があれば、reload が答えなくても、期限が来たら 1 回だけ読み直す', async ({ page }) => {
  // 答えが返ってこない reload でも、期限は守る
  const options = '{ within: 60, reload: () => new Promise(() => {}) }';
  site.folder = await withOptions('v1', options);
  await page.clock.install();
  await page.goto(site.url);
  await controlled(page);
  expect(await until(page)).toBeUndefined();
  await page.fill('input', '書きかけ');
  site.folder = await withOptions('v2', options);
  await look(page);
  await ready(page);
  const first = await until(page);
  const left = (first ?? 0) - (await page.evaluate(() => Date.now()));
  expect(left).toBeGreaterThan(59 * 60_000);
  expect(left).toBeLessThanOrEqual(60 * 60_000);
  // 次の版が届いても、期限は延びない
  await page.clock.runFor(30 * 60_000);
  site.folder = await withOptions('v3', options);
  await lookAndChange(page);
  expect(await until(page)).toBe(first);
  await page.clock.runFor(29 * 60_000);
  await expect(page.locator('input')).toHaveValue('書きかけ');
  await page.clock.runFor(70_000);
  await expect(page.locator('h1')).toHaveText('v3');
  await page.waitForFunction(() => globalThis.version === 'v3');
  // 新しくなったあとは、もう読み直さない
  await page.evaluate(() => {
    document.title = 'そのまま';
  });
  await page.clock.runFor(3 * 60 * 60_000);
  expect(await page.title()).toBe('そのまま');
  expect(await until(page)).toBeUndefined();
});

test('期限が来ても、つながらない間は待ち、つながったら読み直す', async ({ page, context }) => {
  site.folder = await withOptions('v1', '{ within: 5 }');
  await page.clock.install();
  await page.goto(site.url);
  await controlled(page);
  site.folder = await withOptions('v2', '{ within: 5 }');
  await look(page);
  await ready(page);
  await context.setOffline(true);
  await page.clock.runFor(10 * 60_000);
  await expect(page.locator('h1')).toHaveText('v1');
  await context.setOffline(false);
  await page.clock.runFor(6000);
  await expect(page.locator('h1')).toHaveText('v2');
});

test('眠っている間に期限が過ぎたら、画面に戻ったときすぐ読み直す', async ({ page }) => {
  site.folder = await withOptions('v1', '{ within: 5 }');
  await page.clock.install();
  await page.goto(site.url);
  await controlled(page);
  site.folder = await withOptions('v2', '{ within: 5 }');
  await look(page);
  await ready(page);
  // 時計だけ進め、タイマーは動かさない
  await page.clock.setSystemTime(Date.now() + 60 * 60_000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('h1')).toHaveText('v2');
});

test('within は 1 分より短くならない', async ({ page }) => {
  site.folder = await withOptions('v1', '{ within: 0 }');
  await page.goto(site.url);
  await controlled(page);
  site.folder = await withOptions('v2', '{ within: 0 }');
  await look(page);
  await ready(page);
  const left = ((await until(page)) ?? 0) - (await page.evaluate(() => Date.now()));
  expect(left).toBeGreaterThan(30_000);
  expect(left).toBeLessThanOrEqual(60_000);
});

test('ガイドの書き方どおり、自分の API が答えたら読み直し、書きかけは pagehide で残せる', async ({
  page,
}) => {
  const options = `{ reload: () => {
    if (globalThis.forced === undefined) {
      globalThis.forced = false;
      okeru.every(60_000, async (signal) => {
        const answer = await fetch('/api/update', { signal, cache: 'no-store' });
        if (!answer.ok) throw new Error(String(answer.status));
        globalThis.forced = (await answer.json()).force === true;
      });
      addEventListener('pagehide', () => {
        localStorage.setItem('memo', document.querySelector('input').value);
      });
    }
    return globalThis.forced;
  } }`;
  let answer: string | undefined;
  site.server = (path) => (path === '/api/update' ? answer : undefined);
  site.folder = await withOptions('v1', options);
  await page.clock.install();
  await page.goto(site.url);
  await controlled(page);
  await page.fill('input', '書きかけ');
  site.folder = await withOptions('v2', options);
  await look(page);
  await ready(page);
  // API が落ちている間と、まだよいと言わない間は、そのまま
  await page.clock.runFor(61_000);
  answer = '{ "force": false }';
  await page.clock.runFor(61_000);
  await expect(page.locator('h1')).toHaveText('v1');
  answer = '{ "force": true }';
  await page.clock.runFor(61_000);
  // 進めた時計は、本物の答えが届くのを待たない。届く前に次へ進めると、読み直す機会を逃す
  await page.waitForFunction(
    () =>
      Reflect.get(globalThis, 'forced') === true ||
      document.querySelector('h1')?.textContent === 'v2',
  );
  await page.clock.runFor(6000);
  await expect(page.locator('h1')).toHaveText('v2');
  expect(await page.evaluate(() => localStorage.getItem('memo'))).toBe('書きかけ');
});
