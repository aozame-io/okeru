import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { cleanupSource } from '../src/cleanup';
import { build, serve } from './site';

test('ビルドを試したアドレスで開発サーバーを開くと、残っていた古いアプリが片づく', async ({
  page,
}) => {
  const site = await serve(await build('v1'));
  await page.goto(site.url);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const dev = await mkdtemp(join(tmpdir(), 'okeru-dev-'));
  await writeFile(join(dev, 'index.html'), '<h1>dev</h1>');
  await writeFile(join(dev, 'sw.js'), cleanupSource);
  site.folder = dev;
  // 古いアプリが 1 度出て、自分で開発中の画面に変わる
  await page.reload();
  await expect(page.locator('h1')).toHaveText('dev');
  expect(await page.evaluate(() => caches.keys())).toEqual([]);
  site.close();
});
