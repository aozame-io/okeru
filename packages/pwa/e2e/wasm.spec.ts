/** wasm を使うアプリ。画面を開くとすぐ wasm を読む */
import { writeFile } from 'node:fs/promises';

import { expect, test, type Page } from '@playwright/test';

import { finish, type FinishOptions } from '../src/finish';
import { controlled, lookAndChange } from './page';
import { build, manifest, serve, type Site } from './site';
import { wasm } from './wasm';

/** `number` を返す wasm を、版の入った名前で置く。`size` バイトまで太らせる */
async function appOf(number: number, size: number, options: FinishOptions = {}): Promise<string> {
  const folder = await build(`v${String(number)}`);
  await writeFile(`${folder}/run-${String(number)}.wasm`, wasm(number, size));
  await writeFile(
    `${folder}/app.js`,
    `import { startPwa } from './page.js';
startPwa();
const { instance } = await WebAssembly.instantiateStreaming(fetch('/run-${String(number)}.wasm'));
document.querySelector('h1').textContent = 'wasm ' + instance.exports.run();`,
  );
  await finish(folder, { manifest, offline: 'index.html', ...options });
  return folder;
}
const shows = (page: Page, number: number): Promise<void> =>
  expect(page.locator('h1')).toHaveText(`wasm ${String(number)}`);
/** ワーカーが残し終わるまで待つ */
const isKept = (page: Page, path: string): Promise<void> =>
  expect
    .poll(() => page.evaluate(async (url) => (await caches.match(url)) !== undefined, path))
    .toBe(true);
const needs = { needs: ['/*.wasm'] };

let site: Site | undefined;
test.afterEach(() => {
  // 飛ばした試験では、まだ無い
  site?.close();
  site = undefined;
});

async function openTwice(page: Page, size: number): Promise<void> {
  site = await serve(await appOf(1, size));
  await page.goto(site.url);
  await controlled(page);
  await shows(page, 1);
  await isKept(page, '/run-1.wasm');
  site.folder = undefined;
  await page.reload();
  await shows(page, 1);
}
test('小さい wasm は、一度開けば、つながらなくても動く', async ({ page }) => {
  await openTwice(page, 0);
});
test('5 MB を超える wasm も、一度開けば、設定なしで、つながらなくても動く', async ({ page }) => {
  await openTwice(page, 6_000_000);
});

test('画面が読んだばかりの大きい wasm は、もう一度ダウンロードしない', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'ブラウザのキャッシュに何を残すかは、ブラウザが決める');
  site = await serve(await appOf(1, 6_000_000, needs));
  site.headers = { 'cache-control': 'public, max-age=0, must-revalidate' };
  await page.goto(site.url);
  await controlled(page);
  await shows(page, 1);
  await isKept(page, '/run-1.wasm');
  expect(site.asked.filter((path) => path.endsWith('.wasm'))).toHaveLength(1);
});

test('最初に来たとき、画面が読んだファイルを、もう一度サーバーに聞かない', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'ブラウザのキャッシュに何を残すかは、ブラウザが決める');
  site = await serve(await appOf(1, 0));
  site.headers = { 'cache-control': 'public, max-age=31536000, immutable' };
  await page.goto(site.url);
  await controlled(page);
  await shows(page, 1);
  const read = ['/app.js', '/page.js', '/run-1.wasm'];
  await Promise.all(read.map((path) => isKept(page, path)));
  expect(site.asked.filter((path) => read.includes(path)).toSorted()).toEqual(read);
});

test('needs に書いた大きい wasm は、新しい版でも、使う前からつながらずに動く', async ({ page }) => {
  site = await serve(await appOf(1, 6_000_000, needs));
  await page.goto(site.url);
  await controlled(page);
  await shows(page, 1);
  site.folder = await appOf(2, 6_000_000, needs);
  await lookAndChange(page);
  site.folder = undefined;
  await page.reload();
  await shows(page, 2);
});

test('スレッドを使う wasm のためのヘッダーは、つながらないときも付いている', async ({ page }) => {
  site = await serve(await appOf(1, 0));
  site.headers = {
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-embedder-policy': 'require-corp',
  };
  await page.goto(site.url);
  await controlled(page);
  site.folder = undefined;
  await page.reload();
  await shows(page, 1);
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
});
