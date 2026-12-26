/** keep・resend・visited を使わないアプリには、その分のコードが無い小さいワーカーが入る。使っていた版からの乗り換え */
import { expect, test } from '@playwright/test';

import { controlled, lookAndChange } from './page';
import { build, serve, type Site } from './site';

let site: Site;
test.afterEach(() => {
  site.close();
});

test('機能をやめた版になったら、残した返事は消え、送り待ちは届く', async ({ page }) => {
  site = await serve(
    await build('v1', {
      keep: { '/api/*': 'network-first' },
      resend: ['/send'],
      visited: ['/articles/*'],
    }),
  );
  let up = true;
  const got: string[] = [];
  site.server = (path) => (path.startsWith('/articles/') ? '<h1>article</h1>' : undefined);
  site.api = ({ method, path, body }) => {
    if (path.startsWith('/api/')) return { body: 'answer' };
    if (path !== '/send' || method !== 'POST') return undefined;
    if (up) got.push(body);
    return { status: up ? 200 : 503, body: '' };
  };
  await page.goto(site.url);
  await controlled(page);
  await page.goto(`${site.url}articles/1`);
  await page.goto(site.url);
  await page.evaluate(() => fetch('/api/a'));
  const v1 = site.folder;
  site.folder = undefined;
  expect(
    await page.evaluate(async () => {
      const { status } = await fetch('/send', { method: 'POST', body: 'hello' });
      return status;
    }),
  ).toBe(202);
  const data = (): Promise<string[]> =>
    page.evaluate(async () => {
      const names = await caches.keys();
      return names.map((name) => name.split(':data:')[1] ?? '').filter((name) => name !== '');
    });
  expect(await data()).toEqual(expect.arrayContaining(['pages', 'keep:/api/*', 'resend']));

  // 開いたままの画面が、新しい版に切り替わる。サーバーはまだ受け取れない
  up = false;
  site.folder = v1;
  site.folder = await build('v2');
  await lookAndChange(page);
  await expect.poll(data).toEqual(['resend']);
  expect(got).toEqual([]);
  up = true;
  await page.reload();
  await expect.poll(() => got).toEqual(['hello']);
});
