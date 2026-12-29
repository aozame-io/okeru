import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, test, type CDPSession, type Page } from '@playwright/test';

import { finish } from '../src/finish';
import { controlled } from './page';
import { build, manifest, serve, type Site } from './site';

let site: Site | undefined;
test.afterEach(() => {
  // 飛ばした試験では、まだ無い
  site?.close();
  site = undefined;
});

/** 今のワーカーへプッシュを届ける道具 */
async function pusher(page: Page, { url }: Site): Promise<(message: unknown) => Promise<void>> {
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
const shown = (page: Page): Promise<{ title: string; body: string }[]> =>
  page.evaluate(async () => {
    const found = await navigator.serviceWorker.getRegistration();
    const all = (await found?.getNotifications()) ?? [];
    return all.map(({ title, body }) => ({ title, body }));
  });

test('決まった形のプッシュを通知にする。押すと閉じる。自作のコードも足せる', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'プッシュを試しに届けられるのは Chromium だけ');
  const folder = await build('v1');
  // 通知は試験からは押せないので、押したことにするコードをワーカーに足す。addToWorker の試験も兼ねる
  await writeFile(
    join(folder, 'extra.js'),
    `const okeru = 'okeru と同じ名前を使っても、ぶつからない';
let came = 0;
addEventListener('push', () => { came += 1; });
addEventListener('fetch', (event) => {
  if (new URL(event.request.url).pathname === '/came.txt') event.respondWith(new Response(String(came)));
  if (new URL(event.request.url).pathname === '/mine.txt') event.respondWith(new Response('自作'));
});
addEventListener('message', (event) => {
  if (event.data?.press === undefined) return;
  event.waitUntil(registration.getNotifications().then(([notification]) => {
    dispatchEvent(new NotificationEvent('notificationclick', { notification, action: event.data.press }));
  }));
});`,
  );
  await finish(folder, { manifest, addToWorker: join(folder, 'extra.js') });
  site = await serve(folder);
  await context.grantPermissions(['notifications'], { origin: new URL(site.url).origin });
  await page.goto(site.url);
  await controlled(page);
  expect(await page.evaluate(() => fetch('/mine.txt').then((answer) => answer.text()))).toBe(
    '自作',
  );

  const push = await pusher(page, site);
  let before = 0;
  // 届いたことと、通知が出たことを分けて確かめる
  const arrived = async (): Promise<void> => {
    before += 1;
    await expect
      .poll(() => page.evaluate(() => fetch('/came.txt').then((answer) => answer.text())))
      .toBe(String(before));
  };
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ届くのを待つ
  for (const wrong of [
    { ほか: 'の形' },
    'ただの文字列',
    { web_push: 8030, notification: { navigate: '/' } },
    { web_push: 8030, notification: { title: 1, navigate: '/' } },
    { web_push: 8030, notification: { title: '開けない', navigate: 'https://' } },
  ]) {
    await push(wrong);
    await arrived();
  }
  expect(await shown(page)).toEqual([]);
  await push({
    web_push: 8030,
    notification: {
      title: '届いた',
      body: 'なかみ',
      navigate: '/about/',
      app_badge: 3,
      // 名前の無いボタンがあっても、通知は出る
      actions: [{ title: '名前が無い' }, { action: 'open', title: '開く', navigate: 1 }],
    },
  });
  await arrived();
  await expect.poll(() => shown(page)).toEqual([{ title: '届いた', body: 'なかみ' }]);
  // 画面を開くのは、人が本当に押したときだけブラウザが許すので、ここでは確かめられない
  const press = (): Promise<void> =>
    page.evaluate(() => navigator.serviceWorker.controller?.postMessage({ press: '' }));
  await press();
  await expect.poll(() => shown(page)).toEqual([]);
});

test('サーバーに渡す宛先を返す。断られたら undefined、鍵が変われば取り直す', async ({ page }) => {
  site = await serve(await build('v1'));
  await page.goto(site.url);
  await controlled(page);
  // 本物の宛先はブラウザの会社のサーバーが作るので、その手前までを確かめる
  const said = await page.evaluate(async () => {
    const log: string[] = [];
    let answer: NotificationPermission = 'denied';
    let made = 0;
    let current: object | null = null;
    const pushManager = {
      getSubscription: () => Promise.resolve(current),
      subscribe: ({ applicationServerKey }: { applicationServerKey: Uint8Array }) => {
        log.push(`subscribe ${applicationServerKey.join(',')}`);
        made += 1;
        const endpoint = `https://push.invalid/${String(made)}`;
        current = {
          options: { applicationServerKey: Uint8Array.from(applicationServerKey).buffer },
          toJSON: () => ({ endpoint }),
          unsubscribe: () => {
            log.push('unsubscribe');
            current = null;
            return Promise.resolve(true);
          },
        };
        return Promise.resolve(current);
      },
    };
    Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', {
      get: () => pushManager,
    });
    Object.assign(globalThis, {
      PushManager: true,
      Notification: { requestPermission: () => Promise.resolve(answer) },
    });
    const ask = async (key: string): Promise<void> => {
      const found = await okeru.startPush(key);
      log.push(found?.endpoint ?? '無し');
    };
    await ask('AQID');
    answer = 'granted';
    await ask('AQID');
    await ask('AQID');
    await ask('_-8');
    await okeru.stopPush();
    return log;
  });
  expect(said).toEqual([
    '無し',
    'subscribe 1,2,3',
    'https://push.invalid/1',
    'https://push.invalid/1',
    'unsubscribe',
    'subscribe 255,239',
    'https://push.invalid/2',
    'unsubscribe',
  ]);
});
