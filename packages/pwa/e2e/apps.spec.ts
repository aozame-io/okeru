import { expect, test } from '@playwright/test';

import { buildApp, LEFT_ALONE, output, RUST, start, type App } from './apps';

const BUN = process.execPath;
/** コマンドを Bun で動かす。--bun が無いと、中の「node で動かす」という指定に従って Node を探す */
const bin = (name: string): string[] => [BUN, '--bun', 'x', '--no-install', name];
const okeru = (...rest: string[]): string[] => [
  BUN,
  'node_modules/@okeru/pwa/dist/cli.js',
  ...rest,
];
const vite = (name: string, base?: string): App => ({
  name: `vite ${name}`,
  from: 'vite',
  assets: `${name}/public`,
  ...(name === 'react' || name === 'svelte' ? { icon: true as const } : {}),
  build: [[...bin('vite'), 'build']],
  env: { APP: name, BASE: base ?? '/' },
  folder: `${name}/dist`,
  ...(base === undefined ? {} : { base }),
});
const next = bin('next');

/** `pages` は、つながらないときも開ける 2 ページ目。`offline` は、サーバーが描き、見ていないページの代わりに専用のページが出るもの */
const apps: (App & { pages?: true; offline?: true })[] = [
  vite('react', '/base/'),
  { ...vite('preact'), share: true },
  vite('vue'),
  vite('svelte'),
  {
    name: 'big wasm in a worker',
    from: 'wasm',
    assets: 'public',
    icon: true,
    build: [[...bin('vite'), 'build']],
    folder: 'dist',
  },
  RUST,
  {
    name: 'hono-jsx',
    from: 'hono',
    assets: 'public',
    icon: true,
    build: [[BUN, 'build.ts'], okeru()],
    folder: 'dist',
  },
  {
    name: 'hono server',
    from: 'hono',
    assets: 'ssr',
    build: [
      [BUN, 'build', 'ssrclient.ts', '--splitting', '--outdir', 'ssr'],
      okeru('ssr', '--visited', '/'),
    ],
    server: [BUN, 'server.tsx'],
    offline: true,
  },
  {
    name: 'next export',
    from: 'next',
    assets: 'public',
    build: [[...next, 'build'], okeru()],
    env: { EXPORT: '1' },
    folder: 'out',
    share: true,
    pages: true,
  },
  {
    name: 'next server',
    from: 'next',
    assets: 'public',
    build: [[...next, 'build'], okeru('--visited', '/')],
    // 間に bun x をはさむと、止めてもサーバーが残る
    server: [BUN, '--bun', 'node_modules/next/dist/bin/next', 'start'],
    share: true,
    offline: true,
  },
  {
    name: 'astro',
    from: 'astro',
    assets: 'public',
    build: [[...bin('astro'), 'build'], okeru()],
    folder: 'dist',
    pages: true,
  },
  {
    name: 'sveltekit',
    from: 'sveltekit',
    assets: 'static',
    build: [[...bin('vite'), 'build'], okeru()],
    folder: 'build',
    pages: true,
  },
  {
    name: 'nuxt',
    from: 'nuxt',
    assets: 'public',
    icon: true,
    build: [[...bin('nuxi'), 'generate']],
    folder: '.output/public',
    pages: true,
  },
  {
    name: 'astro server',
    from: 'astro',
    assets: 'public',
    build: [[...bin('astro'), 'build'], okeru('--visited', '/')],
    env: { SERVER: '1' },
    server: [BUN, 'dist/server/entry.mjs'],
    offline: true,
  },
  {
    name: 'sveltekit server',
    from: 'sveltekit',
    assets: 'static',
    icon: true,
    named: true,
    build: [[...bin('vite'), 'build']],
    env: { SERVER: '1', VITE_SERVER: '1' },
    server: [BUN, 'build/index.js'],
    offline: true,
  },
  {
    name: 'nuxt server',
    from: 'nuxt',
    assets: 'public',
    icon: true,
    build: [[...bin('nuxi'), 'build']],
    server: [BUN, '.output/server/index.mjs'],
    offline: true,
  },
];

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

      await stop();
      await page.reload();
      await expect(page.locator('h1')).toHaveText(title ?? '');
      // まだ読んでいなかった部品も、つながらないまま読める
      await page.click('button');
      await expect(page.locator('i')).toHaveText('late');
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
