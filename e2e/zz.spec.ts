/* oxlint-disable */
import { copyFile, readFile, writeFile } from 'node:fs/promises';

import { test } from '@playwright/test';

import { controlled } from './page';
import { build, serve } from './site';
const dump = () =>
  (async () => {
    const out: unknown[] = [];
    for (const n of await caches.keys()) {
      const c = await caches.open(n);
      for (const r of await c.keys()) {
        const a = await c.match(r, { ignoreVary: true });
        let t = '';
        try {
          t = (await a!.clone().text()).slice(0, 70);
        } catch (e) {
          t = 'ERR ' + String(e);
        }
        out.push([
          n.slice(-22),
          new URL(r.url).pathname,
          a?.status,
          a?.type,
          a?.headers.get('okeru-unsure'),
          t.length > 0 && r.url.endsWith('/') ? t : t.length,
        ]);
      }
    }
    const g = await navigator.serviceWorker.getRegistration();
    return JSON.stringify([
      out,
      g?.active?.state,
      g?.installing?.state,
      g?.waiting?.state,
      navigator.serviceWorker.controller?.state,
    ]);
  })();
for (const [name, wait, half] of [
  ['', 0, false],
  ['A', 0, false],
  ['B', 0, false],
  ['C', 0, false],
] as const) {
  test(`${name} wait=${wait} half=${half}`, async ({ page }) => {
    test.setTimeout(60_000);
    const site = await serve(await build('v1'));
    const v1 = site.folder!;
    const v2 = await build('v2');
    const h = await build('v2');
    if (half) {
      await copyFile(`${v1}/index.html`, `${h}/index.html`);
      await copyFile(`${v1}/late-v1.js`, `${h}/late-v1.js`);
    }
    for (const f of [v2, h]) {
      const sw = await readFile(`${f}/sw.js`, 'utf8');
      await writeFile(
        `${f}/sw.js`,
        sw.replace('const BUILD = {', `const BUILD = {"variant":"${name}",`),
      );
    }
    site.missing = ['/late-v2.js'];
    site.folder = h;
    const t0 = Date.now();
    const log = (...x: unknown[]) => console.log(name, Date.now() - t0, ...x);
    page.on('console', (m) => log('console', m.text()));
    await page.goto(site.url);
    await page.waitForEvent('console', {
      predicate: (m) => m.text().includes('was not kept'),
      timeout: 20000,
    });
    log('after fail', await page.evaluate(dump));
    site.missing = [];
    site.folder = v2;
    site.asked = [];
    await page.reload();
    log('reloaded', site.asked.join(' '));
    await controlled(page);
    log('controlled', site.asked.join(' '));
    await page.waitForTimeout(wait);
    log('before', await page.evaluate(dump));
    site.folder = undefined;
    for (let i = 0; i < 3; i++) {
      try {
        await page.reload({ timeout: 8000 });
        log('reload ok', await page.textContent('h1'));
        break;
      } catch (e) {
        log('reload failed', String(e).slice(0, 150));
        await page.waitForTimeout(1000);
      }
    }
    site.close();
  });
}
