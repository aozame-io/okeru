import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { cleanupSource } from '../src/build/cleanup';
import { pushWorkerSource } from '../src/build/workerSource';
import { build, serve } from './site';

const workers = [
  { name: '片づけだけのワーカー', source: cleanupSource, allowed: false },
  { name: 'Vite の開発用のワーカー', source: pushWorkerSource, allowed: false },
  {
    name: '通知を許可したあとの、Vite の開発用のワーカー',
    source: pushWorkerSource,
    allowed: true,
  },
];
test.describe('ビルドを試したアドレスで開発サーバーを開くと、残っていた古いアプリが片づく', () => {
  workers.forEach(({ name, source, allowed }) => {
    test(name, async ({ page, context, browserName }) => {
      test.skip(allowed && browserName !== 'chromium', '試験から許可できるのは Chromium だけ');
      const site = await serve(await build('v1'));
      if (allowed)
        await context.grantPermissions(['notifications'], { origin: new URL(site.url).origin });
      await page.goto(site.url);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      const dev = await mkdtemp(join(tmpdir(), 'okeru-dev-'));
      await writeFile(join(dev, 'index.html'), '<h1>dev</h1>');
      await writeFile(join(dev, 'sw.js'), source);
      site.folder = dev;
      // 古いアプリが 1 度出て、自分で開発中の画面に変わる
      await page.reload();
      await expect(page.locator('h1')).toHaveText('dev');
      expect(await page.evaluate(() => caches.keys())).toEqual([]);
      // 通知を出すために、許可があるときだけ残る
      await expect
        .poll(() =>
          page.evaluate(
            async () => (await navigator.serviceWorker.getRegistration()) !== undefined,
          ),
        )
        .toBe(allowed);
      site.close();
    });
  });
});
