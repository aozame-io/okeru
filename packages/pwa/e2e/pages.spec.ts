/** アドレスごとに出すページと、サービスワーカーが触らないアドレス */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { finish, type FinishOptions } from '../src/finish';
import { controlled, lookAndChange, ready } from './page';
import { build, manifest, serve, type Site } from './site';

let site: Site;
test.afterEach(() => {
  site.close();
});

const open = async (page: Page, folder: string): Promise<void> => {
  site = await serve(folder);
  await page.goto(site.url);
  await controlled(page);
};

/** ボードは端末から、設定はサーバーから開くアプリ */
const boards = async (version: string): Promise<string> => {
  const folder = await build(version);
  await mkdir(join(folder, 'settings'));
  const files = {
    'settings/index.html':
      '<!doctype html><html><head></head><body><h1>settings</h1></body></html>',
    'offline.html': '<!doctype html><html><head></head><body><h1>offline</h1></body></html>',
    'boards/plan.txt': 'a plan',
  };
  await mkdir(join(folder, 'boards'));
  await Promise.all(
    Object.entries(files).map(([name, body]) => writeFile(join(folder, name), body)),
  );
  await finish(folder, {
    manifest,
    pages: { '/boards/*': 'index.html' },
    offline: { '/settings/*/*': 'settings/index.html' },
  });
  return folder;
};

test('pages のアドレスは、サーバーに聞かずにそのページを出し、新しい版にも気づく', async ({
  page,
}) => {
  await open(page, await boards('v1'));
  const calls: unknown[] = [];
  site.api = ({ path, headers }) => {
    if (path === '/boards/1' || path === '/about/') calls.push({ path, headers });
    return undefined;
  };
  await page.goto(`${site.url}about/`);
  await expect(page.locator('h1')).toHaveText('about v1');
  await page.goto(`${site.url}boards/1?from=link`);
  await expect(page.locator('h1')).toHaveText('v1');
  expect(calls).toEqual([]);
  // ファイルのあるアドレスは、そのファイルのまま
  await page.goto(`${site.url}boards/plan.txt`);
  await expect(page.locator('body')).toHaveText('a plan');

  await page.goto(`${site.url}boards/2`);
  site.folder = await boards('v2');
  await lookAndChange(page);
  await ready(page);
  expect(await page.evaluate(() => late())).toBe('late v1');
  site.folder = undefined;
  await page.reload();
  await expect(page.locator('h1')).toHaveText('v2');
});

test('offline をアドレスで分けると、つながらないときだけ、そのページを出す', async ({ page }) => {
  await open(page, await boards('v1'));
  site.server = (path) => (path === '/settings/a/b' ? '<h1>server</h1>' : undefined);
  await page.goto(`${site.url}settings/a/b`);
  await expect(page.locator('h1')).toHaveText('server');
  site.folder = undefined;
  await page.reload();
  await expect(page.locator('h1')).toHaveText('settings');
  await page.goto(`${site.url}elsewhere`);
  await expect(page.locator('h1')).toHaveText('offline');
});

test('枠（iframe）の中に出すページも、アドレスで選べる', async ({ page }) => {
  const folder = await build('v1');
  const blank = '<!doctype html><html><head></head><body><h1>blank</h1></body></html>';
  await writeFile(join(folder, 'blank.html'), blank);
  await finish(folder, {
    manifest,
    offline: { '/framed/*': 'blank.html', '/*': 'index.html' },
    ignore: ['/alone/*'],
  });
  await open(page, folder);
  site.folder = undefined;
  const framed = (path: string): Promise<void> =>
    page.evaluate((src) => {
      const frame = document.createElement('iframe');
      frame.src = src;
      document.body.replaceChildren(frame);
    }, path);
  const heading = page.frameLocator('iframe').locator('h1');
  await framed('/other/1');
  await expect(heading).toHaveText('v1');
  await framed('/framed/1');
  await expect(heading).toHaveText('blank');
  // 開けなかった枠が load を知らせるかは、ブラウザによって違う
  const failed = page.waitForEvent('requestfailed', (request) =>
    request.url().endsWith('/alone/1'),
  );
  await framed('/alone/1');
  await failed;
  await page.waitForTimeout(500);
  await expect(heading.filter({ hasText: /^(?:v1|blank)$/u })).toHaveCount(0);
});

test('ignore のアドレスには、画面の移動も画像も送信も、サービスワーカーが返事をしない', async ({
  page,
}) => {
  const options: FinishOptions = {
    ignore: ['/api/*'],
    keep: { '/*': 'network-first' },
    resend: ['/*'],
  };
  await open(page, await build('v1', options));
  site.api = ({ path, method }) =>
    path.startsWith('/api/')
      ? { body: `<h1>${method}</h1>`, headers: { 'content-type': 'text/html' } }
      : undefined;
  const throughWorker: string[] = [];
  page.on('response', (answer) => {
    if (answer.fromServiceWorker()) throughWorker.push(new URL(answer.url()).pathname);
  });
  await page.evaluate(async () => {
    await fetch('/api/data');
    await fetch('/api/send', { method: 'POST', body: 'x' });
    await new Promise((resolve) => {
      const image = new Image();
      image.addEventListener('error', resolve);
      image.src = '/api/picture.png';
    });
  });
  const answer = await page.goto(`${site.url}api/login`);
  expect(answer?.fromServiceWorker()).toBe(false);
  await expect(page.locator('h1')).toHaveText('GET');
  expect(throughWorker.filter((path) => path.startsWith('/api/'))).toEqual([]);
  expect(site.asked).toEqual(
    expect.arrayContaining(['/api/data', '/api/send', '/api/picture.png', '/api/login']),
  );
  // 代わりのページも出さない
  site.folder = undefined;
  await expect(page.goto(`${site.url}api/login`)).rejects.toThrow();
});

test('最初のページをサーバーが描くアプリでも、ignore のページを 2 回頼まない', async ({ page }) => {
  // 先読みが働くのは、index.html が無いアプリ
  const folder = await build('v1', {
    leaveOut: (path) => path === 'index.html',
    ignore: ['/api/*'],
    offline: 'about/index.html',
  });
  await open(page, folder);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  site.server = (path) => (path.startsWith('/api/') ? '<h1>api</h1>' : undefined);
  site.asked = [];
  // ログインの戻り先のように、1 回しか使えないアドレスがある
  await page.goto(`${site.url}api/login`);
  await expect(page.locator('h1')).toHaveText('api');
  expect(site.asked.filter((path) => path === '/api/login')).toEqual(['/api/login']);
});

test('addToWorker がページを返した画面にも、新しい版が来たことを知らせる', async ({ page }) => {
  const extra = join(await build('extra'), 'extra.js');
  await writeFile(
    extra,
    `addEventListener('fetch', (event) => {
  if (new URL(event.request.url).pathname.startsWith('/boards/')) event.respondWith(caches.match(new URL('./', registration.scope).href));
});`,
  );
  await open(page, await build('v1', { addToWorker: extra }));
  await page.goto(`${site.url}boards/1`);
  await expect(page.locator('h1')).toHaveText('v1');
  site.folder = await build('v2', { addToWorker: extra });
  await lookAndChange(page);
  await ready(page);
  expect(await page.evaluate(() => late())).toBe('late v1');
});
