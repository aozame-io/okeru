import { expect, test, type Browser } from '@playwright/test';

import { build, serve } from './site';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';

/** その名前のブラウザで開き、install() を呼ぶ。案内を閉じるまで、答えは返らない */
async function open(browser: Browser, userAgent: string, language: string) {
  const site = await serve(await build('v1'));
  const context = await browser.newContext({ userAgent });
  const page = await context.newPage();
  await page.goto(site.url);
  await page.waitForFunction(() => globalThis.version === 'v1');
  await page.evaluate((lang) => {
    document.documentElement.lang = lang;
    // <style> を許さないサイトでも、見た目が付く
    const policy = document.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = "style-src 'none'";
    document.head.append(policy);
  }, language);
  const canInstall = await page.evaluate(() => pwa.get().canInstall);
  const answer = page.evaluate(() => pwa.install());
  const close = async (): Promise<void> => {
    await context.close();
    site.close();
  };
  return { page, canInstall, answer, close };
}

test('iPhone の Safari では、install() がホーム画面に追加する手順を日本語で見せる', async ({
  browser,
}) => {
  const { page, canInstall, answer, close } = await open(browser, IPHONE, 'ja');
  try {
    expect(canInstall).toBe(true);
    const guide = page.getByRole('dialog', { name: 'ホーム画面に追加' });
    await expect(guide).toBeVisible();
    await expect(guide.getByRole('listitem')).toHaveCount(3);
    await expect(guide).toHaveCSS('border-top-left-radius', '16px');
    await guide.getByRole('button', { name: '閉じる' }).click();
    expect(await answer).toBe(false);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // もう一度押せば、また出る
    expect(await page.evaluate(() => pwa.get().canInstall)).toBe(true);
  } finally {
    await close();
  }
});

test('日本語でないページでは英語になり、Esc でも閉じる', async ({ browser }) => {
  const { page, answer, close } = await open(browser, MAC, 'fr');
  try {
    await expect(page.getByRole('dialog', { name: 'Add this app to the Dock' })).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await answer).toBe(false);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally {
    await close();
  }
});

test('LINE の中では、ブラウザで開き直すように言う', async ({ browser }) => {
  const { page, canInstall, answer, close } = await open(browser, `${IPHONE} Line/15.0`, 'ja');
  try {
    expect(canInstall).toBe(true);
    await expect(page.getByRole('dialog', { name: 'ブラウザで開く' })).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await answer).toBe(false);
  } finally {
    await close();
  }
});

test('入れる方法が無いブラウザでは、canInstall は false で、install() は何も見せない', async ({
  browser,
}) => {
  const { page, canInstall, answer, close } = await open(
    browser,
    'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
    'ja',
  );
  try {
    expect(await answer).toBe(false);
    expect(canInstall).toBe(false);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally {
    await close();
  }
});
