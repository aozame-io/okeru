import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { finish } from '../src/finish';
import { builds, controlled, look, lookAndChange, ready } from './page';
import { build, manifest, serve, type Site } from './site';

let site: Site;
test.beforeEach(async () => {
  site = await serve(await build('v1'));
});
test.afterEach(() => {
  site.close();
});

test('1 回開いただけで、つながらなくても開ける', async ({ page }) => {
  await page.goto(site.url);
  await controlled(page);
  const { folder } = site;
  site.folder = undefined;
  await page.reload();
  await expect(page.locator('h1')).toHaveText('v1');
  expect(await page.evaluate(() => late())).toBe('late v1');
  await page.goto(`${site.url}about/`);
  await expect(page.locator('h1')).toHaveText('about v1');
  await page.goto(`${site.url}users/7`);
  await expect(page.locator('h1')).toHaveText('v1');
  site.folder = folder;
});

test('新しい版が届いても、開いている画面は古い版のまま動き、読み直すと新しくなる', async ({
  page,
}) => {
  await page.goto(site.url);
  await controlled(page);
  await page.fill('input', '書きかけ');
  expect(await page.evaluate(() => pwa.get().ready)).toBe(false);
  site.folder = await build('v2');
  await look(page);
  await ready(page);
  await expect(page.locator('input')).toHaveValue('書きかけ');
  expect(await page.evaluate(async () => [version, await late(), await plain()])).toEqual([
    'v1',
    'late v1',
    'plain v1',
  ]);
  await page.evaluate(() => {
    pwa.update();
  });
  await expect(page.locator('h1')).toHaveText('v2');
  await page.waitForFunction(() => globalThis.version === 'v2');
  expect(await page.evaluate(async () => [await late(), await plain()])).toEqual([
    'late v2',
    'plain v2',
  ]);
  expect(await page.evaluate(() => pwa.get().ready)).toBe(false);
});

test('worker が動いてから開いた画面も、別の画面が新しくなっても古い版のまま動く', async ({
  page,
  context,
}) => {
  await page.goto(site.url);
  await controlled(page);
  const other = await context.newPage();
  await other.goto(site.url);
  await other.fill('input', '書きかけ');
  site.folder = await build('v2');
  await look(page);
  await Promise.all([ready(page), ready(other)]);
  await page.reload();
  await expect(page.locator('h1')).toHaveText('v2');
  await expect(other.locator('input')).toHaveValue('書きかけ');
  expect(await other.evaluate(async () => [await late(), await plain()])).toEqual([
    'late v1',
    'plain v1',
  ]);
});

test('開いたまま 3 回更新されても、最初の版のまま動く', async ({ page, context }) => {
  await page.goto(site.url);
  await controlled(page);
  const other = await context.newPage();
  // oxlint-disable-next-line no-restricted-syntax -- 1 つの画面で、版を順に上げる
  for (const next of ['v2', 'v3', 'v4']) {
    site.folder = await build(next);
    // Playwright をつないだ Chrome では、切り替わる途中に開いた画面が読み込み終わらないことがある。
    // okeru を使わない最小のワーカーでも起き、つながない Chrome では起きなかったので、切り替わるのを待つ
    await lookAndChange(page);
    await other.goto(site.url);
    await expect(other.locator('h1')).toHaveText(next);
  }
  expect(await page.evaluate(async () => [await late(), await plain()])).toEqual([
    'late v1',
    'plain v1',
  ]);
  // 誰も使わない版は消える（v3 は 1 つ前なので残る）。開いたばかりの画面の記録は 1 分残るので、古い記録にする
  await page.close();
  await other.evaluate(async () => {
    const names = await caches.keys();
    const name = names.find((key) => key.endsWith('pins')) ?? '';
    const pins = await caches.open(name);
    const requests = await pins.keys();
    await Promise.all(
      requests.map(async (request) => {
        const found = await pins.match(request);
        const pin = (await found?.json()) as object;
        await pins.put(request, Response.json({ ...pin, since: 0 }));
      }),
    );
  });
  await other.reload();
  await expect.poll(() => builds(other)).toHaveLength(2);
});

test('中身が変わらないファイルは、新しい版でも取り直さない', async ({ page }) => {
  await page.goto(site.url);
  await controlled(page);
  site.asked = [];
  site.folder = await build('v2');
  await look(page);
  await ready(page);
  expect(site.asked).toContain('/late-v2.js');
  expect(site.asked).not.toContain('/same.txt');
  expect(site.asked).not.toContain('/icon-512.png');
});

test('サーバーが作る画面はサーバーに聞き、そのファイルも新しいものを使う', async ({ page }) => {
  await page.goto(site.url);
  await controlled(page);
  site.server = (path) =>
    path === '/server'
      ? '<h1>from the server</h1><script type="module" src="/app.js"></script>'
      : undefined;
  await page.goto(`${site.url}server`);
  await expect(page.locator('h1')).toHaveText('from the server');
  // 新しい版を出した直後。worker はまだ v1 だが、サーバーの画面は v2 のファイルで動く
  site.folder = await build('v2');
  await page.reload();
  await page.waitForFunction(() => globalThis.version === 'v2');
  await page.waitForTimeout(2500);
  // 画面はもう新しいので、「新しい版がある」とは言わない
  expect(await page.evaluate(() => pwa.get().ready)).toBe(false);
  site.folder = await build('v3');
  await look(page);
  await ready(page);
});

test('/about には答えて /about.html には答えないサーバーでも、ページが入る', async ({ page }) => {
  await writeFile(`${site.folder ?? ''}/help.html`, '<html><head></head><h1>help</h1></html>');
  await finish(site.folder ?? '', { manifest });
  site.missing = ['/help.html'];
  await page.goto(site.url);
  await controlled(page);
  site.folder = undefined;
  await page.goto(`${site.url}help`);
  await expect(page.locator('h1')).toHaveText('help');
});

/** 入力が空のときだけ、読み直してよいと答えるアプリ */
const patient = async (name: string): Promise<string> => {
  const folder = await build(name);
  const file = join(folder, 'app.js');
  const code = await readFile(file, 'utf8');
  const reload = `async () => { sessionStorage.asked = Number(sessionStorage.asked ?? 0) + 1; return document.querySelector('input').value === ''; }`;
  await writeFile(file, code.replace('startPwa()', `startPwa({ reload: ${reload} })`));
  await finish(folder, { manifest, offline: 'index.html' });
  return folder;
};

test('reload があれば、よいと言われるまで待ってから、1 回だけ読み直す', async ({ page }) => {
  site.folder = await patient('v1');
  await page.clock.install();
  await page.goto(site.url);
  await controlled(page);
  const asked = (): Promise<unknown> => page.evaluate(() => sessionStorage.getItem('asked'));
  // はじめて入ったときは聞かれない
  expect(await asked()).toBeNull();
  await page.fill('input', '書きかけ');
  site.folder = await patient('v2');
  await look(page);
  await ready(page);
  await expect.poll(asked).toBe('1');
  await page.clock.runFor(6000);
  await expect.poll(asked).toBe('2');
  await expect(page.locator('input')).toHaveValue('書きかけ');
  await page.fill('input', '');
  await page.clock.runFor(6000);
  await expect(page.locator('h1')).toHaveText('v2');
  // 新しくなったあとは、もう聞かれない
  await page.waitForFunction(() => globalThis.version === 'v2');
  await page.clock.runFor(20_000);
  expect(await asked()).toBe('3');
});
