import { expect, test } from '@playwright/test';

import { finish } from '../src/finish';
import { controlled } from './page';
import { build, manifest, serve } from './site';

test('notify() は、画面から通知を出す', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', '試験から許可できるのは Chromium だけ');
  const folder = await build('v1');
  await finish(folder, { manifest });
  const site = await serve(folder);
  const { origin } = new URL(site.url);
  await context.grantPermissions(['notifications'], { origin });
  await page.goto(site.url);
  await controlled(page);
  const said = await page.evaluate(async () => {
    const state = await okeru.notify({
      title: 'できた',
      body: 'なかみ',
      tag: 'done',
      badge: 2,
      buttons: [{ title: '見る', open: '/about/' }],
    });
    const found = await navigator.serviceWorker.getRegistration();
    const all = (await found?.getNotifications()) ?? [];
    return {
      state,
      all: all.map((one) => {
        const data: unknown = one.data;
        return JSON.stringify([one.title, one.body, one.tag, data]);
      }),
    };
  });
  const data = { okeru: { navigate: site.url, actions: { 0: `${origin}/about/` } } };
  expect(said).toEqual({
    state: 'on',
    all: [JSON.stringify(['できた', 'なかみ', 'done', data])],
  });
  site.close();
});

test('notify() は、まだ聞いていなければ、押したときだけ聞く', async ({ page }) => {
  const site = await serve(await build('v1'));
  await page.goto(site.url);
  await controlled(page);
  await page.evaluate(() => {
    const Notification = {
      permission: 'default',
      requestPermission: () => {
        document.title += '聞いた';
        Notification.permission = 'denied';
        return Promise.resolve('denied');
      },
    };
    document.title = '';
    Object.assign(globalThis, { Notification });
    const press = document.createElement('button');
    press.id = 'press';
    const tell = async (): Promise<void> => {
      press.textContent = await okeru.notify({ title: 'a' });
    };
    press.addEventListener('click', () => void tell());
    document.body.append(press);
  });
  const button = page.locator('#press');
  // evaluate() の中は押したときと同じに扱われるので、押していないことにする
  const later = await page.evaluate(() => {
    const active = { configurable: true, value: { isActive: false } };
    Object.defineProperty(navigator, 'userActivation', active);
    const state = okeru.notify({ title: 'a' });
    Reflect.deleteProperty(navigator, 'userActivation');
    return state;
  });
  expect(later).toBe('off');
  await expect(page).toHaveTitle('');
  await button.click();
  await expect(button).toHaveText('refused');
  await expect(page).toHaveTitle('聞いた');
  site.close();
});
