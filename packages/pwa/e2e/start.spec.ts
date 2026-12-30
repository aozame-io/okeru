import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { finish } from '../src/finish';
import { controlled } from './page';
import { build, manifest, serve } from './site';

test('startPwa() を呼び忘れたアプリも、つながらなくても開ける', async ({ page }) => {
  const folder = await build('v1');
  await writeFile(join(folder, 'page.js'), '');
  await writeFile(join(folder, 'app.js'), '');
  await finish(folder, { manifest, offline: 'index.html' });
  const site = await serve(folder);
  try {
    // 画面のコードを止める決まりのあるサイトでも動くよう、別のファイルから始める
    await page.goto(`${site.url}about/`);
    await controlled(page);
    site.folder = undefined;
    await page.goto(site.url);
    await expect(page.locator('h1')).toHaveText('v1');
  } finally {
    site.close();
  }
});

test('addToWorker のコードが先に答え、okeru もそのまま動く', async ({ page }) => {
  const folder = await build('v1');
  const extra = join(folder, 'extra.js');
  await writeFile(
    extra,
    `const BUILD = '同じ名前でも、ぶつからない';
addEventListener('fetch', (event) => {
  if (new URL(event.request.url).pathname === '/mine.txt') event.respondWith(new Response('自作'));
});`,
  );
  await finish(folder, { manifest, offline: 'index.html', addToWorker: extra });
  const site = await serve(folder);
  try {
    await page.goto(site.url);
    await controlled(page);
    site.folder = undefined;
    expect(await page.evaluate(() => fetch('/mine.txt').then((answer) => answer.text()))).toBe(
      '自作',
    );
    await page.reload();
    await expect(page.locator('h1')).toHaveText('v1');
  } finally {
    site.close();
  }
});

test('リンクから開くファイルも、つながらないときに代わりのページにならない', async ({ page }) => {
  const site = await serve(await build('v1'));
  try {
    await page.goto(site.url);
    await controlled(page);
    site.folder = undefined;
    await page.goto(`${site.url}same.txt`);
    await expect(page.locator('body')).toHaveText('the same in every version');
  } finally {
    site.close();
  }
});

test('サーバーが描くアプリは、サーバーが止まると代わりのページが出る', async ({ page }) => {
  // 最初のページがファイルに無いと、ワーカーはページをブラウザに先に取らせる
  const folder = await build('v1', {
    offline: 'about/index.html',
    leaveOut: (path) => path === 'index.html',
  });
  const site = await serve(folder);
  try {
    await page.goto(site.url);
    await controlled(page);
    const early = await page.evaluate(async () => {
      const { navigationPreload } = await navigator.serviceWorker.ready;
      return navigationPreload.getState();
    });
    expect(early.enabled).toBe(true);
  } finally {
    site.close();
  }
  await page.goto(`${site.url}never-seen`);
  await expect(page.locator('h1')).toHaveText('about v1');
});

test('every: 0 と Infinity は「見に行かない」で、休みなく見に行くことにはならない', async ({
  page,
}) => {
  // oxlint-disable-next-line no-restricted-syntax -- 1 つの画面を順に使う
  for (const every of [0, Infinity]) {
    const folder = await build('v1');
    const file = join(folder, 'app.js');
    const code = await readFile(file, 'utf8');
    await writeFile(
      file,
      code.replace(
        'okeru.startPwa()',
        `(ServiceWorkerRegistration.prototype.update = async () => { window.looked = (window.looked ?? 0) + 1; }, okeru.startPwa({ every: ${String(every)} }))`,
      ),
    );
    await finish(folder, { manifest, offline: 'index.html' });
    const site = await serve(folder);
    try {
      await page.goto(site.url);
      await controlled(page);
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (globalThis as unknown as { looked: number }).looked)).toBe(
        1,
      );
    } finally {
      site.close();
    }
  }
});

test('https でない場所の全画面でも、startPwa() と outbox() はアプリを止めない', async ({
  page,
}) => {
  await page.addInitScript(() => {
    // http で開いたときに無いもの
    delete (Navigator.prototype as unknown as Record<string, unknown>)['serviceWorker'];
    delete (Navigator.prototype as unknown as Record<string, unknown>)['storage'];
    Object.defineProperty(navigator, 'standalone', { value: true });
  });
  const site = await serve(await build('v1'));
  try {
    await page.goto(site.url);
    await page.waitForFunction(() => globalThis.version === 'v1');
    await page.evaluate(async () => {
      const box = okeru.outbox();
      await box.send();
      await box.drop('x');
      await box.read('x');
      await okeru.stopPush();
      await pwa.forget();
    });
  } finally {
    site.close();
  }
});

test('@okeru/webview のウィンドウの中では、インストール済みになり、更新はウィンドウに任せる', async ({
  page,
}) => {
  await page.addInitScript(() => {
    // ウィンドウがページより先に置くもの。サービスワーカーは無い
    delete (Navigator.prototype as unknown as Record<string, unknown>)['serviceWorker'];
    type State = { ready: boolean; version: string | undefined; until: Date | undefined };
    let tell: ((state: State) => void) | undefined;
    const found: { updated: number; options: object } = { updated: 0, options: {} };
    Object.assign(globalThis, {
      found,
      find: () => tell?.({ ready: true, version: '1.3.0', until: undefined }),
      okeruWindow: {
        startUpdates: (options: object) => {
          found.options = options;
          return {
            subscribe(listener: (state: State) => void) {
              tell = listener;
              listener({ ready: false, version: undefined, until: undefined });
            },
            update: () => (found.updated += 1),
          };
        },
      },
    });
  });
  const folder = await build('v1');
  const file = join(folder, 'app.js');
  const code = await readFile(file, 'utf8');
  await writeFile(file, code.replace('okeru.startPwa()', 'okeru.startPwa({ within: 50 })'));
  const site = await serve(folder);
  try {
    await page.goto(site.url);
    await page.waitForFunction(() => globalThis.version === 'v1');
    const said = await page.evaluate(() => {
      const before = pwa.get();
      const { find, found } = globalThis as unknown as { find: () => void; found: object };
      find();
      const { ready, version } = pwa.get();
      pwa.update();
      return {
        before: [before.installed, before.way, before.ready],
        ready,
        version,
        asApp: okeru.openedAsApp(),
        found,
      };
    });
    expect(said).toEqual({
      before: [true, undefined, false],
      ready: true,
      version: '1.3.0',
      asApp: true,
      found: { updated: 1, options: { within: 50 } },
    });
  } finally {
    site.close();
  }
});

test('2 回目の startPwa() に別の設定を渡すと、使われないことをコンソールで言う', async ({
  page,
}) => {
  const folder = await build('v1');
  const site = await serve(folder);
  const said: string[] = [];
  page.on('console', (message) => said.push(message.text()));
  try {
    await page.goto(site.url);
    await page.waitForFunction(() => globalThis.version === 'v1');
    const isSame = await page.evaluate(() => {
      okeru.startPwa();
      return okeru.startPwa({ within: 50 }) === pwa;
    });
    expect(isSame).toBe(true);
    const about = said.filter((text) => text.includes('startPwa()'));
    expect(about).toHaveLength(1);
    expect(about[0]).toContain('leaves out within');
  } finally {
    site.close();
  }
});
