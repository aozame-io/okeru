import type { CDPSession, Page } from '@playwright/test';

import type { Site } from './site';

/** 今のワーカーへプッシュを届ける道具 */
export async function pusher(
  page: Page,
  { url }: Pick<Site, 'url'>,
): Promise<(message: unknown) => Promise<void>> {
  const devtools: CDPSession = await page.context().newCDPSession(page);
  const found = new Promise<string>((resolve) => {
    devtools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      const mine = registrations.find(({ scopeURL }) => scopeURL === url);
      if (mine !== undefined) resolve(mine.registrationId);
    });
  });
  // 画面を受け持つのは activate の途中からで、その間に届けたプッシュは捨てられる
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  await devtools.send('ServiceWorker.enable');
  const registrationId = await found;
  const { origin } = new URL(url);
  return async (message) => {
    await devtools.send('ServiceWorker.deliverPushMessage', {
      origin,
      registrationId,
      data: JSON.stringify(message),
    });
  };
}

/** 出ている通知 */
export const shown = (page: Page): Promise<{ title: string; body: string }[]> =>
  page.evaluate(async () => {
    const found = await navigator.serviceWorker.getRegistration();
    const all = (await found?.getNotifications()) ?? [];
    return all.map(({ title, body }) => ({ title, body }));
  });
