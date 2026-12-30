/** TanStack Start と React Router のように、ページをビルドの最後に書き出すフレームワークでの、Vite のプラグイン */
import { afterEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';

import { manifest } from '../e2e/site';
import { okeru } from '../src/vite';
import { built, clear, type Files, projectOf } from './apps';

afterEach(clear);

const builtIn = (folder: string): Files =>
  Object.fromEntries(
    Object.entries({ ...built, 'dist/manifest.webmanifest': JSON.stringify(manifest) }).map(
      ([name, body]) => [name.replace('dist', folder), body],
    ),
  );

describe('ページをあとから書き出すフレームワーク', () => {
  const framework = { name: 'tanstack-start-core:post-build', buildApp: {} };
  /** ブラウザに配る物だけが、別のフォルダーにある */
  const both = (root: string): Parameters<ReturnType<typeof okeru>['configResolved']>[0] => ({
    root,
    base: '/',
    publicDir: join(root, 'public'),
    command: 'build',
    build: { outDir: 'dist', ssr: false },
    environments: { client: { build: { outDir: 'dist/client' } } },
  });
  const isDone = (root: string, folder = 'dist/client'): Promise<boolean> =>
    Bun.file(join(root, folder, 'sw.js')).exists();

  test('全部のページがそろってから仕上げる', async () => {
    const root = await projectOf(builtIn('dist/client'));
    const plugin = okeru();
    const plugins = [framework, plugin];
    await plugin.configResolved({ ...both(root), plugins });
    // サーバーの分の設定でも、もう一度呼ばれる
    const server = { outDir: 'dist/server', ssr: true };
    await plugin.configResolved({ ...both(root), plugins, build: server });
    await plugin.closeBundle.handler();
    expect(await isDone(root)).toBe(false);
    await plugin.buildApp.handler();
    expect(await isDone(root)).toBe(true);
  });

  test('okeru() のあとにあれば、並べ方を言って止まる', async () => {
    const root = await projectOf(builtIn('dist/client'));
    const plugin = okeru();
    await expect(
      plugin.configResolved({ ...both(root), plugins: [plugin, framework] }),
    ).rejects.toThrow('put okeru() last');
  });

  test('Nitro があれば、サーバーをビルドする前に、1 回だけ仕上げる', async () => {
    const root = await projectOf({ ...builtIn('dist/client'), ...builtIn('public') });
    const plugin = okeru();
    const runs: (() => Promise<void>)[] = [];
    plugin.nitro.setup({
      options: { dev: false, output: { publicDir: join(root, 'public') } },
      hooks: { hook: (_, run) => runs.push(run) },
    });
    await plugin.configResolved({ ...both(root), plugins: [framework, plugin] });
    await runs[0]?.();
    expect(await isDone(root, 'public')).toBe(true);
    await plugin.buildApp.handler();
    expect(await isDone(root)).toBe(false);
  });
});
