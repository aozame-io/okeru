/** 端末まわりの関数。全画面と置き場所は本物のブラウザの答えで、時計は進めて試す */
import { expect, test, type Page } from '@playwright/test';

import { build, serve, type Site } from './site';

let site: Site;
test.beforeEach(async () => {
  site = await serve(await build('v1'));
});
test.afterEach(() => {
  site.close();
});
async function open(page: Page): Promise<void> {
  await page.goto(site.url);
  await page.waitForFunction(() => 'okeru' in globalThis);
}

/** display-mode の答えを差し替える。読み直しても効く */
const showAs = (page: Page, mode: string): Promise<unknown> =>
  page.addInitScript((shown) => {
    const real = globalThis.matchMedia.bind(globalThis);
    globalThis.matchMedia = (query) => {
      if (!query.includes('display-mode')) return real(query);
      const list: Partial<MediaQueryList> = { matches: query.includes(`: ${shown})`) };
      return list as MediaQueryList;
    };
  }, mode);
const opened = (page: Page): Promise<{ asApp: boolean; installed: boolean }> =>
  page.evaluate(() => ({ asApp: okeru.openedAsApp(), installed: pwa.get().installed }));

test('アプリの窓は、全画面で読み直してもアプリ。タブは全画面でもタブ', async ({ page }) => {
  await open(page);
  expect(await opened(page)).toEqual({ asApp: false, installed: false });
  await showAs(page, 'fullscreen');
  await open(page);
  expect(await opened(page)).toEqual({ asApp: false, installed: false });
  await showAs(page, 'standalone');
  await open(page);
  expect(await opened(page)).toEqual({ asApp: true, installed: true });
  await showAs(page, 'fullscreen');
  await open(page);
  expect(await opened(page)).toEqual({ asApp: true, installed: true });
});

test('Android で全画面のアプリは、はじめからアプリ', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36',
  });
  const page = await context.newPage();
  await showAs(page, 'fullscreen');
  await open(page);
  expect(await opened(page)).toEqual({ asApp: true, installed: true });
  await context.close();
});

/** 押したときと同じように呼び、答えを返す */
async function press(page: Page): Promise<unknown> {
  await page.evaluate(() => {
    document.body.addEventListener(
      'click',
      () => {
        Object.assign(globalThis, { answer: okeru.toggleFullscreen() });
      },
      { once: true },
    );
  });
  await page.click('h1');
  return page.evaluate(() => (globalThis as unknown as { answer: Promise<string> }).answer);
}

test('全画面にして、戻す。押されていなければ断られる', async ({ page, browserName }) => {
  // page.evaluate は、押したのと同じ扱いになる
  await page.addInitScript(() => {
    addEventListener('load', () => {
      Object.assign(globalThis, { early: okeru.toggleFullscreen() });
    });
  });
  await open(page);
  await page.waitForFunction(() => 'early' in globalThis);
  const early = await page.evaluate(
    () => (globalThis as unknown as { early: Promise<string> }).early,
  );
  // Playwright の WebKit は、押していなくても通すことがある
  if (browserName !== 'webkit') expect(early).toBe('refused');
  expect(await press(page)).toBe('on');
  expect(await page.evaluate(() => document.fullscreenElement?.tagName)).toBe('HTML');
  expect(await press(page)).toBe('off');
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
});

test('前の Safari の名前でも動く。どちらも無ければ unsupported', async ({ page }) => {
  await open(page);
  const answers = await page.evaluate(async () => {
    const root = document.documentElement;
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- 画面の中で動くので、外の関数は使えない
    const set = (target: object, values: Record<string, unknown>): void => {
      Object.entries(values).forEach(([name, value]) => {
        Object.defineProperty(target, name, { configurable: true, value });
      });
    };
    // Chromium には、webkit の付いた名前もある
    set(document, {
      fullscreenElement: undefined,
      exitFullscreen: undefined,
      webkitFullscreenElement: null,
    });
    set(root, { requestFullscreen: undefined, webkitRequestFullscreen: undefined });
    const none = await okeru.toggleFullscreen();
    const change = (element: Element | null) => (): void => {
      setTimeout(() => {
        set(document, { webkitFullscreenElement: element });
        document.dispatchEvent(new Event('webkitfullscreenchange'));
      }, 5);
    };
    set(root, { webkitRequestFullscreen: change(root) });
    set(document, { webkitExitFullscreen: change(null) });
    const on = await okeru.toggleFullscreen();
    const off = await okeru.toggleFullscreen();
    set(root, {
      webkitRequestFullscreen: () => document.dispatchEvent(new Event('webkitfullscreenerror')),
    });
    return [none, on, off, await okeru.toggleFullscreen()];
  });
  expect(answers).toEqual(['unsupported', 'on', 'off', 'refused']);
});

test('置いてある量を答える。答えないブラウザでは undefined', async ({ page }) => {
  await open(page);
  const real = await page.evaluate(() => okeru.storageState());
  expect(real.quota).toBeGreaterThan(0);
  expect(real.usage).toBeGreaterThanOrEqual(0);
  expect(typeof real.persisted).toBe('boolean');
  const [none, asked] = await page.evaluate(() => {
    Object.defineProperty(navigator, 'storage', {
      value: { estimate: () => Promise.reject(new Error('答えない')) },
    });
    return Promise.all([okeru.storageState(), okeru.askPersist()]);
  });
  expect([none.usage, none.quota, none.persisted, asked]).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  const yes = await page.evaluate(() => {
    Object.assign(navigator.storage, { persist: () => Promise.resolve(true) });
    return okeru.askPersist();
  });
  expect(yes).toBe(true);
});

/** 眠っている間のように、タイマーを動かさずに時計だけを進める */
const sleep = (page: Page, minutes: number): Promise<unknown> =>
  page.evaluate((passed) => {
    const now = Date.now() + passed * 60_000;
    Date.now = () => now;
    document.dispatchEvent(new Event('visibilitychange'));
  }, minutes);
const did = (page: Page): Promise<unknown> =>
  page.evaluate(() => (globalThis as unknown as { did: unknown }).did);

test('every: 眠っている間に時刻が過ぎたら、戻ったときにする', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const all: number[] = [];
    const job = okeru.every(30 * 60_000, () => all.push(all.length));
    Object.assign(globalThis, { did: all, job });
  });
  expect(await did(page)).toEqual([0]);
  await sleep(page, 29);
  expect(await did(page)).toEqual([0]);
  await sleep(page, 2);
  expect(await did(page)).toEqual([0, 1]);
  // 時計が前に戻されたら、どれだけたったか分からないので、する
  await sleep(page, -600);
  expect(await did(page)).toEqual([0, 1, 2]);
  await page.evaluate(() => {
    (globalThis as unknown as { job: { stop: () => void } }).job.stop();
  });
  await sleep(page, 600);
  expect(await did(page)).toEqual([0, 1, 2]);
});

test('every: しくじったら早めにやり直し、返らないものは打ち切る', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- 画面の中で動くので、外の関数は使えない
    const wait = (ms: number): Promise<unknown> =>
      new Promise((resolve) => {
        setTimeout(resolve, ms);
      });
    const said: string[] = [];
    const job = okeru.every(
      10_000,
      async (signal) => {
        said.push('始める');
        signal.addEventListener('abort', () => {
          said.push((signal.reason as Error).name);
        });
        if (said.length === 1) throw new Error('つながらない');
        if (said.length === 2) await new Promise(() => {});
      },
      { retry: 40, timeout: 100 },
    );
    await wait(600);
    const all = [...said];
    const worked = await job.now();
    const slow = okeru.every(10_000, () => wait(50));
    const one = slow.now();
    const other = slow.now();
    const same = one === other;
    slow.stop();
    const first = await slow.now();
    job.stop();
    return { all, worked, count: said.length, same, first };
  });
  expect(result).toEqual({
    all: ['始める', '始める', 'TimeoutError', '始める'],
    worked: true,
    count: 5,
    same: true,
    first: false,
  });
});

test('every: first までは待ち、間隔より長くは待たない。過ぎていれば、すぐする', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    const all: string[] = [];
    const minute = 60_000;
    const add = (name: string) => (): void => {
      all.push(name);
    };
    okeru.every(30 * minute, add('10分後'), { first: 10 * minute });
    okeru.every(30 * minute, add('遠すぎる'), { first: 600 * minute });
    okeru.every(30 * minute, add('過ぎた'), { first: -5 * minute });
    Object.assign(globalThis, { did: all });
  });
  expect(await did(page)).toEqual(['過ぎた']);
  await sleep(page, 11);
  expect(await did(page)).toEqual(['過ぎた', '10分後']);
  await sleep(page, 20);
  expect(await did(page)).toEqual(['過ぎた', '10分後', '遠すぎる', '過ぎた']);
});

test('every: 続けてしくじった数で、やり直すまでの時間を決められる', async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const asked: number[] = [];
    let done = 0;
    const job = okeru.every(
      600_000,
      () => {
        done += 1;
        // 1・2・4 回目がしくじる
        if (done !== 3) throw new Error('つながらない');
      },
      {
        retry: (failed) => {
          asked.push(failed);
          // 数でない答えのときは、いつもの 1 分。すぐに何度もやり直さない
          return done === 4 ? Number.NaN : 20;
        },
      },
    );
    const wait = new Promise((resolve) => {
      setTimeout(resolve, 200);
    });
    await wait;
    const before = done;
    await job.now();
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    job.stop();
    const wrong = [{ first: Number.NaN }, { retry: 0 }, { timeout: -1 }].map((options) => {
      try {
        okeru.every(1000, () => {}, options).stop();
        return 'できた';
      } catch (error) {
        return (error as Error).name;
      }
    });
    return { asked, before, done, wrong };
  });
  expect(result).toEqual({
    asked: [1, 2, 1],
    before: 3,
    done: 4,
    wrong: ['RangeError', 'RangeError', 'RangeError'],
  });
});
