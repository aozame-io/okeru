import { expect, test } from '@playwright/test';

import { build, serve, type Site } from './site';

let site: Site;
test.beforeEach(async ({ page }) => {
  site = await serve(await build('v1'));
  await page.goto(site.url);
  await page.waitForFunction(() => 'okeru' in globalThis);
});
test.afterEach(() => {
  site.close();
});

test('隠れて切れても、戻ったら画面を点けたままにし直す。止めたら頼まない', async ({ page }) => {
  const log = await page.evaluate(async () => {
    const said: string[] = [];
    let state = 'visible';
    let last: (EventTarget & { released: boolean }) | undefined;
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- 画面の中で動くので、外の関数は使えない
    const tick = (): Promise<unknown> =>
      new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
    Object.defineProperty(document, 'visibilityState', { get: () => state });
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          await tick();
          said.push('頼む');
          const lock = Object.assign(new EventTarget(), {
            released: false,
            release: () => {
              if (!lock.released) said.push('放す');
              lock.released = true;
              return Promise.resolve();
            },
          });
          last = lock;
          return lock;
        },
      },
    });
    const show = async (now: string): Promise<void> => {
      state = now;
      // 隠れると、ブラウザが自分で放す
      if (now === 'hidden' && last?.released === false) {
        last.released = true;
        last.dispatchEvent(new Event('release'));
      }
      document.dispatchEvent(new Event('visibilitychange'));
      await tick();
      await tick();
    };
    const stop = okeru.keepAwake({
      onChange: (now) => {
        said.push(now);
      },
    });
    await tick();
    await tick();
    await show('hidden');
    await show('visible');
    stop();
    await show('hidden');
    await show('visible');
    said.push('すぐ止める');
    okeru.keepAwake()();
    await tick();
    await tick();
    return said;
  });
  expect(log).toEqual(['頼む', 'on', 'off', '頼む', 'on', '放す', 'すぐ止める', '頼む', '放す']);
});

test('できないブラウザと断られたときは、そう知らせる', async ({ page }) => {
  const said = await page.evaluate(async () => {
    const all: string[] = [];
    const onChange = (now: string): void => {
      all.push(now);
    };
    const value = { request: () => Promise.reject(new Error('電池が少ない')) };
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value });
    const stop = okeru.keepAwake({ onChange });
    okeru.keepAwake()();
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    stop();
    // 本物は prototype にあるので、両方から消す
    Reflect.deleteProperty(navigator, 'wakeLock');
    Reflect.deleteProperty(Navigator.prototype, 'wakeLock');
    okeru.keepAwake({ onChange })();
    return all;
  });
  expect(said).toEqual(['refused', 'unsupported']);
});

test('断られても、触るかキーを押すと頼み直す。点いている間と、止めたあとは頼まない', async ({
  page,
}) => {
  await page.evaluate(() => {
    const said: string[] = [];
    let asked = 0;
    const value = {
      request: () => {
        asked += 1;
        said.push('頼む');
        // Safari は、はじめは人が触ったときだけ許す
        if (asked < 3) return Promise.reject(new Error('触っていない'));
        const lock = Object.assign(new EventTarget(), {
          released: false,
          release: () => {
            lock.released = true;
            return Promise.resolve();
          },
        });
        return Promise.resolve(lock);
      },
    };
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value });
    // 画面が止めても届く
    document.body.addEventListener('pointerup', (event) => {
      event.stopPropagation();
    });
    const stop = okeru.keepAwake({
      onChange: (now) => {
        said.push(now);
      },
    });
    Object.assign(globalThis, { said, stop });
  });
  const said = (): Promise<unknown> =>
    page.evaluate(() => (globalThis as unknown as { said: string[] }).said);
  expect(await said()).toEqual(['頼む', 'refused']);
  await page.click('h1');
  expect(await said()).toEqual(['頼む', 'refused', '頼む']);
  await page.keyboard.press('a');
  const all = ['頼む', 'refused', '頼む', '頼む', 'on'];
  expect(await said()).toEqual(all);
  await page.click('h1');
  expect(await said()).toEqual(all);
  await page.evaluate(() => {
    (globalThis as unknown as { stop: () => void }).stop();
  });
  await page.click('h1');
  expect(await said()).toEqual(all);
});

const agents = {
  'LINE（iPhone）': [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari Line/15.12.1',
    'browser',
  ],
  'Instagram（Android）': [
    'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/146.0.0.0 Mobile Safari/537.36 Instagram 444.0.0.46.85 Android',
    'browser',
  ],
  'Safari（iPhone）': [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
    'ios',
  ],
} as const;
test('インストールできない、アプリの中のブラウザを見分ける', async ({ browser }) => {
  const ways = await Promise.all(
    Object.values(agents).map(async ([userAgent]) => {
      const context = await browser.newContext({ userAgent });
      const page = await context.newPage();
      await page.goto(site.url);
      await page.waitForFunction(() => 'okeru' in globalThis);
      const way = await page.evaluate(() => pwa.get().way);
      await context.close();
      return way;
    }),
  );
  expect(ways).toEqual(Object.values(agents).map(([, way]) => way));
});
