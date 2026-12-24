import { expect, test, type Page } from '@playwright/test';

import type { Pwa } from '../src/page';
import { build, manifest, serve, type Site } from './site';

declare global {
  // oxlint-disable-next-line vars-on-top, no-var -- 試験のアプリが window に置く
  var pwa: Pwa, version: string, late: () => Promise<string>, plain: () => Promise<string>;
}

let site: Site;
test.beforeEach(async () => {
  site = await serve(await build('v1'));
});
test.afterEach(() => {
  site.close();
});

const controlled = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => navigator.serviceWorker.controller !== null);
const look = (page: Page): Promise<unknown> =>
  page.evaluate(async () => {
    const found = await navigator.serviceWorker.getRegistration();
    await found?.update();
  });
/** 新しい版を探させて、そのワーカーに切り替わり終わるまで待つ */
const lookAndChange = (page: Page): Promise<unknown> =>
  page.evaluate(async () => {
    const { serviceWorker } = navigator;
    const changed = new Promise((resolve) => {
      serviceWorker.addEventListener('controllerchange', resolve, { once: true });
    });
    const found = await serviceWorker.getRegistration();
    await found?.update();
    await changed;
    const { controller } = serviceWorker;
    if (controller?.state === 'activated') return;
    await new Promise((resolve) => {
      controller?.addEventListener('statechange', resolve, { once: true });
    });
  });
const ready = (page: Page): Promise<unknown> => page.waitForFunction(() => pwa.get().ready);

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
    for (const request of await pins.keys()) {
      const found = await pins.match(request);
      const pin = (await found?.json()) as object;
      await pins.put(request, Response.json({ ...pin, since: 0 }));
    }
  });
  await other.reload();
  await expect
    .poll(() =>
      other.evaluate(async () => {
        const names = await caches.keys();
        return names.filter((name) => !name.endsWith('pins')).length;
      }),
    )
    .toBe(2);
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

test('途中までしか取れなかった新しい版には切り替えず、そう伝える', async ({ page }) => {
  const said: string[] = [];
  page.on('console', (message) => said.push(message.text()));
  await page.goto(site.url);
  await controlled(page);
  const { rm } = await import('node:fs/promises');
  site.folder = await build('v2');
  await rm(`${site.folder}/late-v2.js`);
  await look(page);
  await expect.poll(() => said.join(',')).toContain('a version was not kept');
  await page.reload();
  await expect(page.locator('h1')).toHaveText('v1');
});

test('/about には答えて /about.html には答えないサーバーでも、ページが入る', async ({ page }) => {
  const { writeFile } = await import('node:fs/promises');
  const { finish } = await import('../src/finish');
  await writeFile(`${site.folder ?? ''}/help.html`, '<html><head></head><h1>help</h1></html>');
  await finish(site.folder ?? '', { manifest });
  site.missing = ['/help.html'];
  await page.goto(site.url);
  await controlled(page);
  site.folder = undefined;
  await page.goto(`${site.url}help`);
  await expect(page.locator('h1')).toHaveText('help');
});
