import { writeFile } from 'node:fs/promises';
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
