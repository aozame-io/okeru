/** サンプルのアプリ（examples）を、公開するときと同じアドレスで動かす。先に `mise run examples` でビルドしておく */
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { controlled } from './page';
import { png, serve, type Site } from './site';

const SITE = join(import.meta.dir, '../../../examples/.site');
const BASE = '/okeru/demo/';

let site: Site;
test.beforeEach(async () => {
  site = await serve(SITE, BASE);
});
test.afterEach(() => {
  site.close();
});

const open = async (page: Page, app: string): Promise<string> => {
  const url = new URL(`${BASE}${app}/`, site.url).href;
  await page.goto(url);
  await controlled(page);
  return url;
};

/** 自分のフォルダだけのアプリとして入れられて、つながらなくても開ける */
async function works(page: Page, app: string, title: string): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  const url = await open(page, app);
  const devtools = await page.context().newCDPSession(page);
  const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors');
  // 試験のブラウザはシークレットの窓なので、それだけは出る
  expect(installabilityErrors.map(({ errorId }) => errorId)).toEqual(['in-incognito']);
  const scope = await page.evaluate(async () => {
    const found = await navigator.serviceWorker.getRegistration();
    return found?.scope;
  });
  expect(scope).toBe(url);
  site.folder = undefined;
  await page.goto(url);
  // 画面の幅で題名の場所が変わるアプリは、見えないほうも HTML に持っている
  await expect(page.getByText(title).filter({ visible: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
}
(
  [
    ['check', 'okeru 実機チェック'],
    ['memo', 'メモ'],
    ['timer', 'タイマー'],
    ['album', 'アルバム'],
    ['reader', 'ひとくちレシピ'],
    ['budget', '家計簿'],
    ['todo', 'やること'],
    ['calendar', '予定表'],
  ] as const
).forEach(([app, title]) => {
  test(`${app} を入れられて、つながらなくても開ける`, ({ page }) => works(page, app, title));
});

test('memo は、つながらないときに書いたものが残る', async ({ page }) => {
  await open(page, 'memo');
  site.folder = undefined;
  await page.reload();
  await page.getByLabel('新しいメモ').fill('牛乳を買う');
  await page.getByRole('button', { name: '残す' }).click();
  await page.reload();
  await expect(page.getByText('牛乳を買う')).toBeVisible();
});

test('timer は、動いているあいだだけ画面をつけたままにする', async ({ page }) => {
  await page.addInitScript(() => {
    const held = { count: 0 };
    Object.assign(globalThis, { held });
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: () => {
          held.count += 1;
          return Promise.resolve({
            released: false,
            release: () => {
              held.count -= 1;
              return Promise.resolve();
            },
          });
        },
      },
    });
  });
  await open(page, 'timer');
  const held = (): Promise<number> =>
    page.evaluate(() => (globalThis as unknown as { held: { count: number } }).held.count);
  expect(await held()).toBe(0);
  await page.getByRole('button', { name: '始める' }).click();
  await expect.poll(held).toBe(1);
  await expect(page.getByRole('timer')).toHaveText('2:58');
  await page.getByRole('button', { name: '止める' }).click();
  await expect.poll(held).toBe(0);
});

/** ほかのアプリから共有されたときと同じ形で送る */
const share = (page: Page, name: string, bytes: number[]): Promise<void> =>
  page.evaluate(
    ([field, data]) => {
      const form = document.createElement('form');
      Object.assign(form, { method: 'POST', enctype: 'multipart/form-data', action: './' });
      const input = document.createElement('input');
      const files = new DataTransfer();
      files.items.add(new File([new Uint8Array(data)], 'ねこ.png', { type: 'image/png' }));
      Object.assign(input, { type: 'file', name: field, files: files.files });
      form.append(input);
      document.body.append(form);
      setTimeout(() => {
        form.submit();
      });
    },
    [name, bytes] as const,
  );

test('album は、共有された写真をしまい、開き直しても出す', async ({ page }) => {
  await open(page, 'album');
  await share(page, 'pictures', [...png(8)]);
  await expect(page.getByAltText('ねこ.png')).toBeVisible();
  site.folder = undefined;
  await page.reload();
  await expect(page.getByAltText('ねこ.png')).toHaveCount(1);
});

test('check は、共有を受け取ると「できた」になる', async ({ page }) => {
  await open(page, 'check');
  await expect(page.locator('#share')).toContainText('まだ');
  await share(page, 'files', [...png(8)]);
  await expect(page.locator('#share')).toContainText('できた');
  await expect(page.getByAltText('ねこ.png')).toBeVisible();
});

test('check は、LINE の中で開くと外のブラウザへ案内する', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/15.0.0',
  });
  const page = await context.newPage();
  await open(page, 'check');
  await expect(page.locator('#inside')).toContainText('できた');
  await expect(page.locator('#inside')).toContainText('ブラウザで開く');
  await context.close();
});

test('reader は、見たレシピだけがつながらなくても開ける', async ({ page }) => {
  const url = await open(page, 'reader');
  await page.getByRole('link', { name: /塩むすび/u }).click();
  await expect(page.getByRole('heading', { name: '塩むすび' })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const found = await caches.match(location.href);
        return found !== undefined;
      }),
    )
    .toBe(true);
  // 見たファイルの控えは、画面が出てから少しあとに取られる
  await page.waitForTimeout(1500);
  site.folder = undefined;
  await page.goto(url);
  await page.getByRole('link', { name: /塩むすび/u }).click();
  await expect(page.getByRole('heading', { name: '塩むすび' })).toBeVisible();
  await expect(page.locator('#copied')).toBeVisible();
  await page.goto(`${url}recipes/toast`);
  await expect(page.getByRole('heading')).toHaveText('まだ見ていないページだよ');
});

test('budget は、つながらないときに付けたものが残り、設定のページも開ける', async ({ page }) => {
  const url = await open(page, 'budget');
  site.folder = undefined;
  await page.reload();
  await expect(page.getByText('オフラインだよ')).toHaveCount(0);
  await page.context().setOffline(true);
  await expect(page.getByText('オフラインだよ')).toBeVisible();
  await page.getByLabel('金額（円）').fill('1200');
  await page.getByRole('button', { name: '付ける' }).click();
  await page.reload();
  await expect(page.getByRole('list', { name: '今月使ったお金' })).toContainText('1,200円');
  await expect(page.getByText('48,800円')).toBeVisible();
  await page.goto(`${url}#/settings`);
  await page.getByLabel('1 か月の予算').fill('60000');
  await page.goto(`${url}#/`);
  await expect(page.getByText('58,800円')).toBeVisible();
});

test('todo は、残りの数をアイコンに出し、消したものを元に戻せる', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(navigator, {
      setAppBadge: (count: number) => {
        document.documentElement.dataset['badge'] = String(count);
        return Promise.resolve();
      },
    });
  });
  await open(page, 'todo');
  const badge = page.locator('html');
  // oxlint-disable-next-line no-restricted-syntax -- 同じ入力欄を使うので、1 つずつ足す
  for (const title of ['牛乳を買う', '本を返す']) {
    await page.getByLabel('新しいやること').fill(title);
    await page.getByRole('button', { name: '足す' }).click();
  }
  await expect(badge).toHaveAttribute('data-badge', '2');
  await page.getByLabel('牛乳を買う', { exact: true }).click();
  await expect(badge).toHaveAttribute('data-badge', '1');
  await page.getByRole('button', { name: '「本を返す」を消す' }).click();
  await expect(badge).toHaveAttribute('data-badge', '0');
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(badge).toHaveAttribute('data-badge', '1');
});

test('calendar は、長押しの「予定を足す」で開くと、足す画面が出る', async ({ page }) => {
  const url = await open(page, 'calendar');
  await page.goto(`${url}?new`);
  await expect(page.getByLabel('何をする？')).toBeFocused();
  await page.getByLabel('何をする？').fill('歯医者');
  await page.getByRole('dialog').getByRole('button', { name: '足す', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.reload();
  await expect(page.getByText('歯医者')).toBeVisible();
});

['budget', 'todo', 'calendar'].forEach((app) => {
  test(`${app} は、iPhone で開くと入れ方の手順を見せる`, async ({ browser }) => {
    const context = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      viewport: { width: 390, height: 780 },
    });
    const page = await context.newPage();
    await open(page, app);
    await page.getByRole('button', { name: '入れ方を見る' }).click();
    const steps = page.getByRole('dialog');
    await expect(steps).toContainText('ホーム画面に追加');
    await steps.getByRole('button', { name: '閉じる' }).last().click();
    await expect(steps).toBeHidden();
    await context.close();
  });
});

test('budget は、LINE の中で開くと外のブラウザで開き直す手順を見せる', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/15.0.0',
  });
  const page = await context.newPage();
  await open(page, 'budget');
  await page.getByRole('button', { name: '入れ方を見る' }).click();
  await expect(page.getByRole('dialog')).toContainText('ブラウザ');
  await context.close();
});
