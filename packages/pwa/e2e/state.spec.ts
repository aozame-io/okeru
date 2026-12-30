/** Rust の関数の結果を、画面の状態にする。フレームワークやライブラリに、関数をそのまま渡す */
import { expect, test } from '@playwright/test';

import { buildApp, start, type App } from './apps';

const app: App = {
  name: 'state',
  from: 'state',
  assets: 'public',
  build: [[process.execPath, '--bun', 'x', '--no-install', 'vite', 'build']],
  folder: 'dist',
};

test('Rust の関数の結果が状態になり、古い結果や消えた部品の結果は出ない', async ({ page }) => {
  test.setTimeout(200_000);
  const { url, stop } = await start(app, await buildApp(app));
  const wrong: string[] = [];
  page.on('pageerror', (error) => wrong.push(error.message));
  try {
    await page.goto(url);
    const shown = page.locator('p:not(.stream)');
    await expect(shown).toHaveText(['1', '1', '1', '1', '1']);
    const type = async (word: string): Promise<void> => {
      await page.getByLabel('react').fill(word);
      await page.getByLabel('vue').fill(word);
      await page.getByLabel('svelte').fill(word);
    };
    // 前の結果の方が、あとに届く
    await type('b');
    await type('abc');
    await expect(shown).toHaveText(['3', '3', '3', '3', '3']);
    await expect(page.locator('.stream')).toHaveText('ABC');
    await page.waitForTimeout(500);
    await expect(shown).toHaveText(['3', '3', '3', '3', '3']);
    await type('bad');
    await expect(shown).toHaveText(Array.from({ length: 5 }, () => 'not this one'));
    // 途中で部品が消える
    await page.getByLabel('react').fill('c');
    await page.getByLabel('react').fill('');
    await page.waitForTimeout(500);
    expect(await page.evaluate('says.stopped')).toBeGreaterThan(3);
    expect(wrong).toEqual([]);
  } finally {
    await stop();
  }
});
