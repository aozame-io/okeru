/** ほかのライブラリで公開したアプリを okeru に替えたとき、前に開いた人の画面がどうなるか（docs/guide/moving.md） */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { cleanupSource } from '../src/cleanup';
import { buildApp, start, type App } from './apps';
import { codeIn } from './guide';
import { serve } from './site';

const BUN = process.execPath;
const bin = (name: string): string[] => [BUN, '--bun', 'x', '--no-install', name];

/** ガイドに載せた、古いキャッシュを消すコード */
async function dropping(): Promise<string> {
  const text = await readFile(join(import.meta.dir, '../../../docs/guide/moving.md'), 'utf8');
  const found = codeIn(text).find(({ code }) => code.includes('dropOldCaches'));
  if (found === undefined) throw new Error('the guide has no code that drops the old caches');
  return new Bun.Transpiler({ loader: 'ts' }).transformSync(found.code);
}

const h1 = (page: Page): Promise<string | null> => page.textContent('h1');
const cacheNames = (page: Page): Promise<string[]> => page.evaluate(() => caches.keys());
/** 古いアプリを、オフラインで開けて API の返事も残っている所まで使う */
async function useOld(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.reload();
  expect(await h1(page)).toBe('old');
  await expect.poll(() => cacheNames(page)).toContain('apis');
}
/** 新しいワーカーが受け持つまで待つ */
const taken = (page: Page): Promise<void> =>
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
const onlyOurs = (page: Page): Promise<void> =>
  expect
    .poll(async () => {
      const names = await cacheNames(page);
      return names.length > 0 && names.every((name) => name.startsWith('okeru:'));
    })
    .toBe(true);

const vite = (name: string, env: Record<string, string>, files: App['files'] = {}): App => ({
  name: `moving vite ${name}`,
  from: 'moving-vite',
  assets: 'public',
  icon: '.',
  build: [[...bin('vite'), 'build']],
  env,
  files,
});

(
  [
    { name: 'sw.js のまま', old: {}, now: {} },
    {
      name: '変えてあった名前のまま',
      old: { WORKER: 'service-worker.js' },
      now: { WORKER: 'service-worker.js' },
    },
    {
      name: '違う名前と、古い名前の片づけ',
      old: { WORKER: 'service-worker.js' },
      now: { WORKER: 'okeru-sw.js' },
      files: { 'public/service-worker.js': cleanupSource },
    },
  ] as const
).forEach(({ name, old, now, ...more }, at) => {
  test(`vite-plugin-pwa から（${name}）`, async ({ page }) => {
    const files = { 'guide.js': await dropping() };
    const [before, after] = await Promise.all([
      buildApp(vite(`old ${String(at)}`, { ...old, OLD: '1' }, files)),
      buildApp(
        vite(`new ${String(at)}`, now, { ...files, ...('files' in more ? more.files : {}) }),
      ),
    ]);
    const site = await serve(join(before, 'dist'));
    site.api = ({ path }) => (path === '/api/me' ? { body: 'secret' } : undefined);
    await useOld(page, site.url);
    site.folder = join(after, 'dist');
    // 古いワーカーがページを残しているので、1 回目は古いまま
    await page.reload();
    if (!('files' in more)) {
      await taken(page);
      expect(await h1(page)).toBe('old');
      await page.reload();
    }
    await expect(page.locator('h1')).toHaveText('new');
    await onlyOurs(page);
    await taken(page);
    site.folder = undefined;
    await page.reload();
    await expect(page.locator('h1')).toHaveText('new');
    site.close();
  });
});

test('next-pwa から', async ({ page }) => {
  const files = { 'app/guide.js': await dropping() };
  const next: App = {
    name: 'moving next new',
    from: 'moving-next',
    assets: 'public',
    build: [
      [...bin('next'), 'build'],
      [BUN, 'node_modules/@okeru/pwa/dist/cli.js'],
    ],
    server: [BUN, '--bun', 'node_modules/next/dist/bin/next', 'start'],
    offline: true,
    files,
  };
  const old: App = {
    ...next,
    name: 'moving next old',
    build: [[...bin('next'), 'build', '--webpack']],
    env: { OLD: '1' },
  };
  const [before, after] = await Promise.all([buildApp(old), buildApp(next)]);
  const first = await start(old, before);
  try {
    await useOld(page, first.url);
  } finally {
    await first.stop();
  }
  const { url, stop } = await start(next, after, new URL(first.url).port);
  try {
    // ページはサーバーから先に取るので、1 回目から新しい
    await page.goto(url);
    await expect(page.locator('h1')).toHaveText('new');
    await taken(page);
    await page.reload();
    await onlyOurs(page);
  } finally {
    await stop();
  }
  await page.goto(new URL('never-seen', url).href);
  await expect(page.locator('h1')).toHaveText('offline page');
});
