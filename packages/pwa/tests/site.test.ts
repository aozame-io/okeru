/** 公開したアプリを調べる doctor */
import { afterEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';

import { serve, type Site } from '../e2e/site';
import { diagnose } from '../src/doctor/doctor';
import type { FinishOptions } from '../src/finish';
import { clear, finished, found, page, says } from './apps';

const sites: Site[] = [];
afterEach(async () => {
  sites.splice(0).forEach((site) => {
    site.close();
  });
  await clear();
});

describe('公開したアプリ', () => {
  async function published(options: FinishOptions = {}, base = '/'): Promise<Site> {
    const root = await finished({ base, ...options });
    const site = await serve(join(root, 'dist'), base);
    sites.push(site);
    return site;
  }

  test('正しく配っているものには、何も言わない', async () => {
    const site = await published();
    expect(await found(site.url)).toEqual([]);
    const inside = await published({}, '/app/');
    expect(await found(`${inside.url}app/`)).toEqual([]);
    expect(await found(`${inside.url}app/about/`)).toEqual([]);
  });

  test('届かないファイルと、変わって届くファイルを見つける', async () => {
    const site = await published();
    site.missing.push('/app.js');
    site.server = (path) => (path === '/about/' ? 'changed on the way' : undefined);
    site.missing.push('/about', '/about/index.html');
    says(await found(site.url), [
      'mistake: 1 file the service worker keeps did not come: /app.js.',
      'warning: 1 file came in another form than the build wrote: /about/',
    ]);
  });

  test('無いファイルにページを返す公開先でも、無いと分かる', async () => {
    const site = await published();
    const all = ['/sw.js', '/manifest.webmanifest'];
    site.server = (path) => (all.includes(path) ? page : undefined);
    says(await found(site.url), [
      'mistake: the manifest /manifest.webmanifest is not JSON',
      'mistake: there is no service worker at /sw.js, where the host',
    ]);
    all.splice(0, 2, '/app.js');
    says(await found(site.url), ['did not come: /app.js.']);
  });

  test('ワーカーの配り方のまちがいを見つける', async () => {
    const site = await published();
    const as = async (status: number, headers: Record<string, string>): Promise<string[]> => {
      site.api = ({ path }) =>
        path === '/sw.js' ? { status, headers, body: 'addEventListener;' } : undefined;
      return found(site.url);
    };
    says(await as(404, {}), ['there is no service worker at /sw.js (404)']);
    says(await as(302, { location: '/login' }), ['/sw.js is redirected to /login']);
    says(await as(200, { 'content-type': 'text/plain' }), ['/sw.js is served as text/plain']);
    says(await as(200, { 'content-type': 'text/javascript' }), [
      'mistake: /sw.js was not written by okeru',
    ]);
  });

  test('長くためさせる Cache-Control を注意する', async () => {
    const site = await published();
    const kept = async (value: string): Promise<string[]> => {
      site.headers = { 'cache-control': value };
      return found(site.url);
    };
    says(await kept('public, max-age=31536000, immutable'), [
      'warning: /sw.js is served with `Cache-Control: public',
    ]);
    expect(await kept('max-age=0, s-maxage=86400')).toHaveLength(1);
    expect(await kept('max-age=600')).toEqual([]);
    expect(await kept('no-cache, max-age=86400')).toEqual([]);
  });

  test('Content-Security-Policy が止めるものを見つける', async () => {
    const site = await published();
    const under = async (policy: string): Promise<string[]> => {
      site.headers = { 'content-security-policy': policy };
      return found(site.url);
    };
    expect(await under("default-src 'self'")).toEqual([]);
    expect(await under("script-src 'nonce-abc' 'strict-dynamic'")).toEqual([]);
    says(await under("default-src 'none'; script-src 'self'; connect-src 'self'"), [
      'stops the manifest',
    ]);
    says(await under('worker-src blob:; connect-src https://api.example.com'), [
      'stops the service worker,',
      '/sw.js stops what the service worker fetches',
    ]);
  });

  test('manifest をつないでいないページと、ワーカーの外のページを見つける', async () => {
    const site = await published({}, '/app/');
    const link = '<link rel="manifest" href="/app/manifest.webmanifest">';
    site.server = (path) =>
      path === '/' ? `<html><head>${link}</head></html>` : path === '/bare' ? page : undefined;
    says(await found(site.url), ['/ is outside /app/, the folder of the service worker']);
    says(await found(`${site.url}bare`), [
      'the page links no manifest',
      'there is no service worker at /sw.js',
    ]);
  });

  test('開けないアドレスは、そう言って終わる', async () => {
    const site = await published();
    await expect(diagnose(`${site.url}nothing.txt`)).rejects.toThrow('answered 404');
    site.close();
    await expect(diagnose(site.url)).rejects.toThrow('did not answer');
  });
});
