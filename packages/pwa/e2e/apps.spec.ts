import { expect, test } from '@playwright/test';

import { apps, BUN, okeru } from './appList';
import { buildApp, LEFT_ALONE, output, RUST, start, type App } from './apps';

apps.forEach((app) => {
  test(`${app.name}: ビルドしたアプリが、インストールでき、つながらなくても開ける`, async ({
    page,
    context,
  }) => {
    if (app === RUST) test.setTimeout(400_000);
    const cwd = await buildApp(app);
    const { url, stop } = await start(app, cwd);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      // 正しく作ったアプリに、doctor がまちがいを言わない
      const built = app.folder ?? (app.from === 'hono' ? app.assets : undefined);
      await Promise.all(
        [built, url].map(async (target) => {
          const said = await output(
            okeru('doctor', ...(target === undefined ? [] : [target])),
            cwd,
          );
          expect(said).toContain('okeru: nothing wrong was found');
        }),
      );
      const worker = await page.request.get(new URL('sw.js', url).href);
      expect(await worker.text()).toContain(JSON.stringify(LEFT_ALONE));
      await page.goto(url);
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await expect(page.locator('#s')).toContainText('"ready":false');
      const devtools = await context.newCDPSession(page);
      const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors');
      // 試験のブラウザはシークレットなので、それだけは必ず出る
      expect(installabilityErrors.map(({ errorId }) => errorId)).toEqual(['in-incognito']);
      if (app.icon !== undefined) {
        // 画像 1 枚から作ったものが、つながっていて、本当に配られている
        const links = page.locator('link[rel="manifest"], link[rel="apple-touch-icon"]');
        const hrefs = await links.evaluateAll((all) =>
          all.map((link) => (link as HTMLLinkElement).href),
        );
        expect(hrefs.length).toBeGreaterThan(0);
        const answers = await Promise.all(hrefs.map((href) => page.request.get(href)));
        expect(answers.filter((answer) => answer.status() !== 200)).toEqual([]);
      }
      const title = await page.textContent('h1');

      // サーバーが描くページは、開いた少しあとに残る
      if (app.offline === true) {
        await expect
          .poll(() =>
            page.evaluate(async () => {
              const copy = await caches.match(location.href);
              return copy?.status;
            }),
          )
          .toBe(200);
      }

      const goTo = async (to: string): Promise<void> => {
        await page.click(`a[href="/${to}"]`);
        await expect(page.locator('h1')).toHaveText(to);
        await page.goto(url);
      };
      // サーバーが答えるデータは、一度見たものだけが残る
      if (app.link !== undefined && app.offline === true) await goTo(app.link);

      await stop();
      await page.reload();
      await expect(page.locator('h1')).toHaveText(title ?? '');
      // まだ読んでいなかった部品も、つながらないまま読める
      await page.click('button');
      await expect(page.locator('i')).toHaveText('late');
      // 画面の中のリンクで移る。ページを読み直さず、部品とデータだけを読む
      if (app.link !== undefined) await goTo(app.link);
      if (app.share === true) {
        await page.evaluate(() => {
          const form = document.createElement('form');
          form.method = 'POST';
          form.enctype = 'multipart/form-data';
          form.innerHTML =
            '<input name="words" value="https://example.com/"><input name="pictures" type="file">';
          const all = new DataTransfer();
          all.items.add(new File(['a'], 'a.png', { type: 'image/png' }));
          const input = form.querySelector<HTMLInputElement>('[type="file"]');
          if (input !== null) input.files = all.files;
          document.body.append(form);
          setTimeout(() => {
            form.submit();
          });
        });
        await expect(page.locator('b')).toHaveText('https://example.com/ a.png');
      }
      if (app.offline === true) {
        await page.goto(new URL('never-seen', url).href);
        await expect(page.locator('h1')).toHaveText('offline page');
      }
      if (app.pages === true) {
        await page.goto(new URL('about', url).href);
        await expect(page.locator('h1')).toHaveText('about');
      }
      expect(errors).toEqual([]);
    } finally {
      await stop();
    }
  });
});

test('hono のサーバーは、ブラウザで動くコードを 1 行も書かなくても、つながらないときに開ける', async ({
  page,
}) => {
  const app: App = {
    name: 'hono server without a client',
    from: 'hono',
    assets: 'ssr',
    icon: true,
    offline: true,
    build: [okeru('ssr')],
    env: { NO_CLIENT: '1' },
    server: [BUN, 'server.tsx'],
  };
  const cwd = await buildApp(app);
  const { url, stop } = await start(app, cwd);
  try {
    expect(await output(okeru('doctor', url), cwd)).toContain('okeru: nothing wrong was found');
    await page.goto(url);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await stop();
    await page.goto(new URL('never-seen', url).href);
    await expect(page.locator('h1')).toHaveText('offline page');
  } finally {
    await stop();
  }
});
