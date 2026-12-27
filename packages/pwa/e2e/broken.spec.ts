/** 版の全部がすんなり届かないとき */
import { appendFile, copyFile, rm, writeFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';

import { finish } from '../src/finish';
import { builds, controlled, look, lookAndChange, ready } from './page';
import { build, manifest, serve, type Site } from './site';

/** 3 MB のファイルが版ごとに変わるアプリ */
const heavy = async (version: string): Promise<string> => {
  const folder = await build(version);
  await writeFile(`${folder}/heavy.bin`, Buffer.alloc(3_000_000, version));
  await finish(folder, { manifest });
  return folder;
};

let site: Site;
test.beforeEach(async () => {
  site = await serve(await build('v1'));
});
test.afterEach(() => {
  site.close();
});

test('途中までしか取れなかった新しい版には切り替えず、そう伝える', async ({ page }) => {
  test.setTimeout(30_000);
  const said: string[] = [];
  page.on('console', (message) => said.push(message.text()));
  await page.goto(site.url);
  await controlled(page);
  site.folder = await build('v2');
  await rm(`${site.folder}/late-v2.js`);
  await look(page);
  // 2 回取り直してから、あきらめる
  await expect.poll(() => said.join(','), { timeout: 15_000 }).toContain('a version was not kept');
  await page.reload();
  await expect(page.locator('h1')).toHaveText('v1');
});

test('配り終わる前に見つけた新しい版には、古い版のファイルを混ぜない', async ({ page }) => {
  await page.goto(site.url);
  await controlled(page);
  const v2 = await build('v2');
  const later = await build('v2');
  // sw.js だけ新しく、plain.js はまだ v1、late-v2.js はまだ無い
  await copyFile(`${site.folder ?? ''}/plain.js`, `${v2}/plain.js`);
  site.missing = ['/late-v2.js'];
  site.folder = v2;
  await look(page);
  await page.waitForTimeout(1000);
  site.missing = [];
  site.folder = later;
  site.asked = [];
  await ready(page);
  // 取れていたものは取り直さない
  expect(site.asked.toSorted()).toEqual(['/late-v2.js', '/plain.js']);
  await page.reload();
  site.folder = undefined;
  expect(await page.evaluate(async () => [await late(), await plain()])).toEqual([
    'late v2',
    'plain v2',
  ]);
});

test('配る途中で中身を変えるサーバーでも、オフラインで開ける', async ({ page }) => {
  await appendFile(`${site.folder ?? ''}/index.html`, '<p>added</p>');
  await page.goto(site.url);
  await controlled(page);
  site.folder = undefined;
  await page.reload();
  await expect(page.locator('p')).toHaveText('added');
});

test('最初の版が途中で切れても、次の版で最初から動く', async ({ page }) => {
  test.setTimeout(30_000);
  await rm(`${site.folder ?? ''}/plain.js`);
  await page.goto(site.url);
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const found = await navigator.serviceWorker.getRegistration();
          const names = await caches.keys();
          return names.length > 0 && !found?.installing;
        }),
      { timeout: 15_000 },
    )
    .toBe(true);
  expect(await builds(page)).toHaveLength(1);
  site.folder = await build('v2');
  await page.reload();
  // 読み直さなくても、この画面からオフラインで使える
  await controlled(page);
  await expect.poll(() => builds(page)).toHaveLength(1);
  site.folder = undefined;
  expect(await page.evaluate(() => late())).toBe('late v2');
});

test('容量が足りなければ使っていない版を消し、それでも足りなければ今の版のまま動く', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', '容量を決められるのは Chromium だけ');
  test.setTimeout(30_000);
  site.folder = await heavy('v1');
  await page.goto(site.url);
  await controlled(page);
  const devtools = await context.newCDPSession(page);
  await devtools.send('Storage.overrideQuotaForOrigin', {
    origin: new URL(site.url).origin,
    quotaSize: 4_000_000,
  });
  const said: string[] = [];
  page.on('console', (message) => said.push(message.text()));
  site.folder = await heavy('v2');
  await look(page);
  await expect.poll(() => said.join(','), { timeout: 15_000 }).toContain('a version was not kept');
  // 入らなかった版の残りが、場所を取り続けない
  expect(await builds(page)).toHaveLength(1);
  await page.reload();
  await expect(page.locator('h1')).toHaveText('v1');
  // 2 版ぶんは入るが、3 版ぶんは入らない
  await devtools.send('Storage.overrideQuotaForOrigin', {
    origin: new URL(site.url).origin,
    quotaSize: 8_000_000,
  });
  // 取り直しは 2 秒後と 6 秒後
  await expect
    .poll(
      async () => {
        await page.reload();
        return page.textContent('h1');
      },
      { timeout: 15_000 },
    )
    .toBe('v2');
  await page.reload();
  await page.evaluate(async () => {
    const names = await caches.keys();
    await caches.delete(names.find((name) => name.endsWith('pins')) ?? '');
  });
  await page.reload();
  site.folder = await heavy('v3');
  await lookAndChange(page);
  await page.reload();
  await expect(page.locator('h1')).toHaveText('v3');
});

test('配り終わる前に始めた最初の版が途中で切れても、古い版のファイルを残さない', async ({
  page,
}) => {
  test.setTimeout(40_000);
  const v2 = await build('v2');
  const half = await build('v2');
  // sw.js だけ新しく、最初の画面はまだ v1、late-v2.js はまだ無い
  await copyFile(`${site.folder ?? ''}/index.html`, `${half}/index.html`);
  await copyFile(`${site.folder ?? ''}/late-v1.js`, `${half}/late-v1.js`);
  site.missing = ['/late-v2.js'];
  site.folder = half;
  const said: string[] = [];
  page.on('console', (message) => said.push(message.text()));
  await page.goto(site.url);
  await expect.poll(() => said.join(','), { timeout: 15_000 }).toContain('a version was not kept');
  site.missing = [];
  site.folder = v2;
  await page.reload();
  await controlled(page);
  site.folder = undefined;
  await page.reload();
  await expect(page.locator('h1')).toHaveText('v2');
});

test('配り終わるのが遅くても、前の版の画面を新しい版のものとして残さない', async ({ page }) => {
  test.setTimeout(40_000);
  const v1 = site.folder ?? '';
  await page.goto(site.url);
  await controlled(page);
  const half = await build('v2');
  const v2 = await build('v2');
  await copyFile(`${v1}/index.html`, `${half}/index.html`);
  const said: string[] = [];
  page.on('console', (message) => said.push(message.text()));
  site.folder = half;
  await look(page);
  await expect.poll(() => said.join(','), { timeout: 15_000 }).toContain('a version was not kept');
  site.folder = v2;
  await lookAndChange(page);
  await page.reload();
  await expect(page.locator('h1')).toHaveText('v2');
});

test('無いファイルの代わりに画面を返すサーバーでも、画面を部品として残さない', async ({ page }) => {
  test.setTimeout(40_000);
  await page.goto(site.url);
  await controlled(page);
  const v2 = await build('v2');
  await rm(`${v2}/late-v2.js`);
  site.server = (path) => (path === '/late-v2.js' ? '<!doctype html><h1>v1</h1>' : undefined);
  const said: string[] = [];
  page.on('console', (message) => said.push(message.text()));
  site.folder = v2;
  await look(page);
  await expect.poll(() => said.join(','), { timeout: 15_000 }).toContain('a version was not kept');
  await page.reload();
  await expect(page.locator('h1')).toHaveText('v1');
});
