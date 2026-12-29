/** 乗り換えの試験（moving.spec.ts と movingNext.spec.ts）で、画面を動かす手順 */
import { expect, type Page } from '@playwright/test';

export const h1 = (page: Page): Promise<string | null> => page.textContent('h1');
const cacheNames = (page: Page): Promise<string[]> => page.evaluate(() => caches.keys());
/** 古いアプリを、オフラインで開けて API の返事も残っている所まで使う */
export async function useOld(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.reload();
  expect(await h1(page)).toBe('old');
  await expect.poll(() => cacheNames(page)).toContain('apis');
}
/** 新しいワーカーが受け持つまで待つ */
export const taken = (page: Page): Promise<void> =>
  expect
    .poll(() =>
      page.evaluate(async () => {
        const names = await caches.keys();
        const registration = await navigator.serviceWorker.getRegistration();
        // 切り替わる途中は、古いワーカーがまだ active のことがある
        return (
          names.some((name) => name.includes(':build:')) &&
          registration?.installing === null &&
          registration.waiting === null &&
          registration.active?.state === 'activated'
        );
      }),
    )
    .toBe(true);
/** 残っているのが okeru のキャッシュだけ */
export const onlyOurs = (page: Page): Promise<void> =>
  expect
    .poll(async () => {
      const names = await cacheNames(page);
      return names.length > 0 && names.every((name) => name.startsWith('okeru:'));
    })
    .toBe(true);
