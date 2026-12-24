/** 試験用のアプリの画面を動かす手順 */
import type { Page } from '@playwright/test';

// oxlint-disable-next-line import/no-namespace -- 画面側の全部を、試験のアプリが window.okeru に置く
import type * as Okeru from '../src/page';
import type { Pwa } from '../src/page';

declare global {
  // oxlint-disable-next-line vars-on-top, no-var -- 試験のアプリが window に置く
  var okeru: typeof Okeru,
    pwa: Pwa,
    version: string,
    late: () => Promise<string>,
    plain: () => Promise<string>;
}

export const controlled = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => navigator.serviceWorker.controller !== null);
export const look = (page: Page): Promise<unknown> =>
  page.evaluate(async () => {
    const found = await navigator.serviceWorker.getRegistration();
    await found?.update();
  });
/** 新しい版を探させて、そのワーカーに切り替わり終わるまで待つ */
export const lookAndChange = (page: Page): Promise<unknown> =>
  page.evaluate(async () => {
    const { serviceWorker } = navigator;
    const changed = new Promise((resolve) => {
      serviceWorker.addEventListener('controllerchange', resolve, { once: true });
    });
    const found = await serviceWorker.getRegistration();
    await found?.update();
    await changed;
    const { controller } = serviceWorker;
    if (controller?.state === 'activated') return;
    await new Promise((resolve) => {
      controller?.addEventListener('statechange', resolve, { once: true });
    });
  });
export const ready = (page: Page): Promise<unknown> => page.waitForFunction(() => pwa.get().ready);

/** 版のキャッシュの名前。古い順 */
export const builds = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    const names = await caches.keys();
    return names.filter((name) => name.includes(':build:'));
  });
