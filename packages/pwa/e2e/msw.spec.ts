/** MSW（Mock Service Worker）と一緒に使う。どちらも同じ場所のサービスワーカーなので、okeru が譲る */
import { expect, test, type Page } from '@playwright/test';

import { buildApp, start, type App } from './apps';

const BUN = process.execPath;
const VITE = [BUN, '--bun', 'node_modules/vite/bin/vite.js'];
const INIT = [BUN, '--bun', 'x', '--no-install', 'msw', 'init', 'public'];
const ORDERS = ['okeru first', 'msw first'];
const MOCKS = 'mockServiceWorker.js';

type Look = typeof globalThis & { look: () => Promise<string> };
const look = (page: Page): Promise<string> => page.evaluate(() => (globalThis as Look).look());
const workerOf = (page: Page): Promise<string | undefined> =>
  page.evaluate(async () => {
    const found = await navigator.serviceWorker.getRegistration();
    return found?.active?.scriptURL.split('/').pop();
  });

/** 開くたびに MSW が答え、少したっても答え続ける */
async function answered(page: Page, url: string): Promise<void> {
  const see = async (): Promise<void> => {
    await expect(page.locator('#said')).toHaveText('mocked');
    // okeru のワーカーは、始まってから入れ替わるまでに少しかかる
    await page.waitForTimeout(1500);
    expect(await look(page)).toBe('mocked');
    expect(await workerOf(page)).toBe(MOCKS);
  };
  await page.goto(url);
  await see();
  // oxlint-disable-next-line no-restricted-syntax -- 前の読み直しが終わってから、次をする
  for (const _ of [1, 2, 3]) {
    await page.reload();
    await see();
  }
}

const ways: App[] = [
  {
    name: 'msw init',
    from: 'msw',
    assets: 'public',
    icon: true,
    build: [INIT, [...VITE, 'build']],
  },
  {
    name: 'msw plugin',
    from: 'msw',
    assets: 'public',
    icon: true,
    build: [[...VITE, 'build']],
    env: { PLUGIN: '1' },
  },
];
ways.forEach((app) => {
  test(`${app.name}: 開発サーバーでもビルドでも、始める順によらず、MSW が答え続ける`, async ({
    browser,
  }) => {
    const cwd = await buildApp(app);
    expect(await Bun.file(`${cwd}/dist/${MOCKS}`).exists()).toBe(true);
    // 使う人の端末には残さない
    expect(await Bun.file(`${cwd}/dist/sw.js`).text()).not.toContain(MOCKS);
    const modes = [{ ...app, server: VITE }, app];
    await Promise.all(
      modes.map(async (mode) => {
        const { url, stop } = await start(mode, cwd);
        try {
          await Promise.all(
            ORDERS.map(async (order) => {
              const context = await browser.newContext();
              await answered(await context.newPage(), `${url}?order=${order}`);
              await context.close();
            }),
          );
        } finally {
          await stop();
        }
      }),
    );
  });
});

test('前に試したビルドが残っていても、開発サーバーで MSW が答える', async ({ browser }) => {
  const app: App = {
    name: 'msw after a build',
    from: 'msw',
    assets: 'public',
    icon: true,
    build: [INIT, [...VITE, 'build']],
  };
  const cwd = await buildApp(app);
  // oxlint-disable-next-line no-restricted-syntax -- Vite の開発サーバーは、1 つのプロジェクトに 1 つしか動かない
  for (const order of ORDERS) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const before = await start(app, cwd);
    await page.goto(before.url);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await before.stop();
    const { url, stop } = await start({ ...app, server: VITE }, cwd, new URL(before.url).port);
    // 古いアプリが 1 度出て、自分で開発中の画面に変わる
    await page.reload();
    await expect(page.locator('script[src="/@vite/client"]')).toHaveCount(1);
    await answered(page, `${url}?order=${order}`);
    await context.close();
    await stop();
  }
});

const SILENT = `import { worker } from './mocks.js';
await worker.start({ quiet: true, onUnhandledRequest: 'bypass' });
globalThis.look = async () => (await fetch('/api/word')).json();
document.querySelector('#said').textContent = await globalThis.look();
`;
test('startPwa() を呼ばないアプリでも、MSW が答え続ける', async ({ page }) => {
  const app: App = {
    name: 'msw without a call',
    from: 'msw',
    assets: 'public',
    icon: true,
    build: [INIT, [...VITE, 'build']],
    files: { 'main.js': SILENT },
  };
  const { url, stop } = await start(app, await buildApp(app));
  const starting = await page.request.get(new URL('okeru-start.js', url).href);
  expect(starting.ok()).toBe(true);
  await answered(page, url);
  await stop();
});

test('MSW をやめたページでは、残っていた MSW のワーカーが okeru のものに替わる', async ({
  page,
}) => {
  const app: App = {
    name: 'msw left behind',
    from: 'msw',
    assets: 'public',
    icon: true,
    build: [INIT, [...VITE, 'build']],
  };
  const { url, stop } = await start(app, await buildApp(app));
  await page.goto(url);
  await page.evaluate(async (name) => {
    await navigator.serviceWorker.ready;
    await navigator.serviceWorker.register(`/${name}`);
  }, MOCKS);
  await expect.poll(() => workerOf(page)).toBe(MOCKS);
  await page.reload();
  expect(await workerOf(page)).toBe(MOCKS);
  await expect.poll(() => workerOf(page), { timeout: 30_000 }).toBe('sw.js');
  await stop();
});
