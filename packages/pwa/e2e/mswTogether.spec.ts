/** ビルドしたアプリでは、MSW が答えている間も、okeru のオフライン・更新が動く（ワーカーは 1 つ） */
import { expect, test, type Page } from '@playwright/test';

import { buildApp, output, start, type App } from './apps';
import { pusher, shown } from './pusher';

// 依存を入れてビルドするので長い
test.describe.configure({ timeout: 120_000 });

const BUN = process.execPath;
const BUILD = [BUN, '--bun', 'node_modules/vite/bin/vite.js', 'build'];
const INIT = [BUN, '--bun', 'x', '--no-install', 'msw', 'init', 'public'];
const MOCKS = 'mockServiceWorker.js';
const CONFIG = `import { okeru } from '@okeru/pwa/vite';
export default { plugins: [okeru({ keep: { '/api/*': 'network-first' }, resend: ['/sent/*'] })] };
`;

type Shown = typeof globalThis & {
  look: () => Promise<string>;
  pwa: { get: () => { ready: boolean } };
};
const look = (page: Page): Promise<string> => page.evaluate(() => (globalThis as Shown).look());
const isReady = (page: Page): Promise<boolean> =>
  page.evaluate(() => (globalThis as Shown).pwa.get().ready);

/** MSW が答え、ワーカーは MSW の名前のもの 1 つだけ */
async function mocked(page: Page): Promise<void> {
  await expect(page.locator('#said')).toHaveText('mocked');
  await expect.poll(() => look(page)).toBe('mocked');
  const workers = await page.evaluate(async () => {
    const all = await navigator.serviceWorker.getRegistrations();
    return all.map(({ active }) => active?.scriptURL.split('/').pop());
  });
  expect(workers).toEqual([MOCKS]);
}

/** okeru が端末に残したもの全部の中身 */
const keptTexts = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    const names = await caches.keys();
    const all = await Promise.all(
      names.map(async (name) => {
        const cache = await caches.open(name);
        const files = await cache.matchAll();
        const texts = await Promise.all(files.map((file) => file.text()));
        return texts.map((text) => `${name} ${text}`);
      }),
    );
    return all.flat();
  });

const appOf = (name: string, files: App['files'] = {}): App => ({
  name,
  from: 'msw',
  assets: 'public',
  icon: true,
  build: [INIT, BUILD],
  files: { 'vite.config.js': CONFIG, ...files },
});

const packageOf = async (): Promise<string> => {
  const text = await Bun.file(`${import.meta.dir}/apps/msw/package.json`).text();
  return text.replace(/("msw": ")[^"]+/u, '$12.15.0');
};

['3', '2'].forEach((version) => {
  test(`MSW ${version}: オフラインでも開き、新しいビルドに気づき、その間も MSW が答える`, async ({
    browser,
  }) => {
    const app = appOf(
      `msw together ${version}`,
      version === '2' ? { 'package.json': await packageOf() } : {},
    );
    const cwd = await buildApp(app);
    // oxlint-disable-next-line no-restricted-syntax -- 同じフォルダーをビルドし直すので、1 つずつ
    for (const order of ['okeru first', 'msw first']) {
      const server = await start(app, cwd);
      const at = `${server.url}?order=${order}`;
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(at);
      await mocked(page);
      await page.reload();
      await mocked(page);

      // 新しいビルドが来ても、読み直す前からあとまで MSW が答える
      const main = await Bun.file(`${cwd}/main.js`).text();
      await Bun.write(`${cwd}/main.js`, `${main}\ndocument.title = 'newer ${order}';\n`);
      await output(BUILD, cwd);
      await page.evaluate(async () => {
        const found = await navigator.serviceWorker.getRegistration();
        await found?.update();
      });
      await expect.poll(() => isReady(page), { timeout: 20_000 }).toBe(true);
      expect(await look(page)).toBe('mocked');
      await page.reload();
      await expect(page).toHaveTitle(`newer ${order}`);
      await mocked(page);

      // MSW の作った返事は、端末に残らない
      const texts = await keptTexts(page);
      expect(texts.length).toBeGreaterThan(3);
      expect(texts.filter((text) => text.endsWith('"mocked"'))).toEqual([]);

      await server.stop();
      await page.reload();
      await mocked(page);
      // 最後のページを閉じても、アプリはオフラインで開く
      await page.close();
      const next = await context.newPage();
      await next.goto(at);
      await mocked(next);
      await context.close();
    }
  });
});

test('MSW が素通しした通信は、okeru がオフラインに備える。通知も出る', async ({
  page,
  browserName,
}) => {
  const app = appOf('msw lets through', {
    'public/api/real.json': '"real"',
  });
  const { url, stop } = await start(app, await buildApp(app));
  await page.goto(`${url}?order=okeru first`);
  await mocked(page);
  const real = (): Promise<unknown> =>
    page.evaluate(async () => {
      const answer = await fetch('/api/real.json?at=1');
      return answer.text();
    });
  expect(await real()).toBe('"real"');
  if (browserName === 'chromium') {
    await page.context().grantPermissions(['notifications']);
    const push = await pusher(page, { url });
    await push({ web_push: 8030, notification: { title: 'came', body: '', navigate: '/' } });
    await expect.poll(() => shown(page)).toEqual([{ title: 'came', body: '' }]);
  }
  await stop();
  expect(await real()).toBe('"real"');
  const sent = await page.evaluate(async () => {
    const answer = await fetch('/sent/one', { method: 'POST', body: 'words' });
    return answer.status;
  });
  expect(sent).toBe(202);
  await mocked(page);
});

test('startPwa() を呼ばないアプリでも、新しいビルドのあとで MSW が答え続ける', async ({ page }) => {
  const main = `import { worker } from './mocks.js';
await worker.start({ quiet: true, onUnhandledRequest: 'bypass' });
globalThis.look = async () => (await fetch('/api/word')).json();
document.querySelector('#said').textContent = await globalThis.look();
`;
  const app = appOf('msw together without a call', { 'main.js': main });
  const cwd = await buildApp(app);
  const { url, stop } = await start(app, cwd);
  await page.goto(url);
  await mocked(page);
  await Bun.write(`${cwd}/main.js`, `${main}document.title = 'newer';\n`);
  await output(BUILD, cwd);
  // 古い画面が開き、そのあいだに新しいワーカーへ替わる
  await page.reload();
  await mocked(page);
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
        setTimeout(resolve, 8000);
      }),
  );
  await mocked(page);
  await page.reload();
  await expect(page).toHaveTitle('newer');
  await stop();
  await page.reload();
  await mocked(page);
});

test('条件を付けて MSW を使うアプリの、本番のビルドには、MSW が入らない', async ({ page }) => {
  const main = `import { startPwa } from '@okeru/pwa';
if (import.meta.env.DEV || import.meta.env.MODE === 'mock') {
  const { worker } = await import('./mocks.js');
  await worker.start();
}
startPwa();
globalThis.look = async () => (await fetch('/api/word')).headers.get('content-type');
document.querySelector('#said').textContent = 'started';
`;
  const app = appOf('msw only while developing', { 'main.js': main });
  const cwd = await buildApp(app);
  const withMsw = async (): Promise<string[]> => {
    const names = await Array.fromAsync(new Bun.Glob('**/*.{js,html}').scan(`${cwd}/dist`));
    const found = await Promise.all(
      names.map(async (name) => {
        const text = await Bun.file(`${cwd}/dist/${name}`).text();
        return /MOCK_ACTIVATE|KEEPALIVE_REQUEST/u.test(text) ? [name] : [];
      }),
    );
    return found.flat();
  };
  // モックのためのビルドには入る。sw.js には、それでも入らない
  await output([...BUILD, '--mode', 'mock'], cwd);
  const mock = await withMsw();
  expect(mock).toContain(MOCKS);
  expect(mock.length).toBeGreaterThan(1);
  expect(mock).not.toContain('sw.js');
  await output(BUILD, cwd);
  // `msw init` が public に置いた、MSW のままのファイルだけ。だれも起動しない
  expect(await withMsw()).toEqual([MOCKS]);
  expect(await Bun.file(`${cwd}/dist/${MOCKS}`).text()).toBe(
    await Bun.file(`${cwd}/public/${MOCKS}`).text(),
  );
  const { url, stop } = await start(app, cwd);
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toMatch(
    /\/sw\.js$/u,
  );
  await stop();
});
