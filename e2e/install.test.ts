/** 公開する形に固めた物を、使う人と同じように npm で入れて動かす。フォルダを写すだけでは、files の書き忘れに気づけない */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { cp, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { exports as entries, name as packageName, version } from '../package.json';
import { codeIn } from './guide';
import { manifest, png } from './site';

const ROOT = join(import.meta.dir, '..');
/** package.json の engines の一番古い版と、mise.toml の版 */
const NODES = [['mise', 'x', 'node@22.12.0', '--', 'node'], ['node']];
const CLI = 'node_modules/@okeru/okeru/dist/cli.js';
let app = '';

async function run(
  command: readonly string[],
): Promise<{ code: number; out: string; error: string }> {
  const child = Bun.spawn([...command], { cwd: app, stdout: 'pipe', stderr: 'pipe' });
  const [out, error, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { code, out, error };
}

/** ビルドしたてのフォルダ */
async function builtFolder(): Promise<string> {
  const dist = join(app, 'dist');
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist);
  await Promise.all([
    Bun.write(join(dist, 'index.html'), '<html><head></head><body></body></html>'),
    Bun.write(join(dist, 'manifest.webmanifest'), JSON.stringify(manifest)),
    ...[192, 512].map((size) => Bun.write(join(dist, `icon-${String(size)}.png`), png(size))),
  ]);
  return dist;
}

beforeAll(async () => {
  app = await mkdtemp(join(tmpdir(), 'okeru-install-'));
  await cp(join(import.meta.dir, 'apps/types'), app, { recursive: true });
  const packed = await run(['npm', 'pack', ROOT, '--json']);
  expect(packed.error).not.toContain('npm error');
  const installed = await run([
    'npm',
    'install',
    '--no-audit',
    '--no-fund',
    `./okeru-okeru-${version}.tgz`,
  ]);
  expect(installed).toMatchObject({ code: 0 });
}, 120_000);
afterAll(async () => {
  await rm(app, { recursive: true, force: true });
});

test('依存を 1 つも連れてこない', async () => {
  const lock = JSON.parse(await readFile(join(app, 'package-lock.json'), 'utf8')) as {
    packages: Record<string, { dependencies?: unknown; peerDependencies?: unknown }>;
  };
  const okeru = lock.packages['node_modules/@okeru/okeru'];
  expect(okeru).toBeDefined();
  expect(okeru?.dependencies).toBeUndefined();
  expect(okeru?.peerDependencies).toBeUndefined();
});

NODES.forEach((node) => {
  const which = node.length === 1 ? '今の Node' : '一番古い Node';
  test(`${which}: すべての入口が、import でも require でも読める`, async () => {
    const names = Object.keys(entries)
      .filter((entry) => !entry.endsWith('.json') && !entry.endsWith('-sw.js'))
      .map((entry) => entry.replace('.', packageName));
    const code = `const { createRequire } = await import('node:module');
      const require = createRequire(process.cwd() + '/x.js');
      for (const name of ${JSON.stringify(names)}) { await import(name); require(name); }
      require.resolve('@okeru/okeru/cleanup-sw.js'); require('@okeru/okeru/package.json');`;
    expect(await run([...node, '--input-type=module', '-e', code])).toMatchObject({
      code: 0,
      out: '',
    });
  }, 60_000);

  test(`${which}: CLI がフォルダを仕上げ、使い方と間違いを短く言う`, async () => {
    const dist = await builtFolder();
    expect(await run([...node, CLI, 'dist', '--offline', 'index.html'])).toMatchObject({ code: 0 });
    expect(await readFile(join(dist, 'sw.js'), 'utf8')).toStartWith('const BUILD = ');
    await rm(join(dist, 'sw.js'));
    expect(await run([...node, CLI])).toMatchObject({ code: 0 });
    expect(await readFile(join(dist, 'sw.js'), 'utf8')).toContain('"offline":"./"');
    expect(await run([...node, CLI, 'clean', 'dist'])).toMatchObject({ code: 0 });
    expect(await readFile(join(dist, 'sw.js'), 'utf8')).toContain('unregister');

    expect(await run([...node, CLI, '--version'])).toEqual({
      code: 0,
      out: `${version}\n`,
      error: '',
    });
    const help = await run([...node, CLI, '--help']);
    expect(help).toMatchObject({ code: 0, error: '' });
    expect(help.out).toContain('--offline');
    const typo = await run([...node, CLI, 'dist', '--ofline', 'index.html']);
    expect(typo.code).toBe(1);
    expect(typo.error).toContain('--ofline');
    expect(typo.error).not.toContain('    at ');
  }, 60_000);
});

test('npx で okeru として動く', async () => {
  expect(await run(['npx', '--no-install', 'okeru', '--version'])).toMatchObject({
    code: 0,
    out: `${version}\n`,
  });
});

(
  [
    ['nodenext', 'nodenext'],
    ['preserve', 'bundler'],
  ] as const
).forEach(([module, resolution]) => {
  test(`型が通り、間違いも見つかる（moduleResolution: ${resolution}）`, async () => {
    const result = await run([
      'node',
      'node_modules/typescript/bin/tsc',
      '--noEmit',
      '--strict',
      '--skipLibCheck',
      '--exactOptionalPropertyTypes',
      '--target',
      'es2024',
      '--types',
      'node',
      '--module',
      module,
      '--moduleResolution',
      resolution,
      'config.ts',
    ]);
    expect(result).toMatchObject({ code: 0, out: '' });
  }, 60_000);
});

test('ガイドと README に載せたコードが、固めた物の型に通る', async () => {
  const docs = join(ROOT, 'docs/guide');
  const pages = await readdir(docs);
  const written = await Promise.all(
    [join(ROOT, 'README.md'), ...pages.map((name) => join(docs, name))].map(async (page) => {
      const names = codeIn(await readFile(page, 'utf8')).map(async ({ language, code }, at) => {
        // ワーカーに足すコードはモジュールではなく、画面の型とも合わない
        if (!['ts', 'tsx', 'js'].includes(language) || code.startsWith('// my-worker.js'))
          return [];
        const name = `guide-${basename(page, '.md')}-${String(at)}.${language === 'tsx' ? 'tsx' : 'ts'}`;
        await Bun.write(join(app, name), code);
        return [name];
      });
      const all = await Promise.all(names);
      return all.flat();
    }),
  );
  const files = written.flat();
  expect(files.length).toBeGreaterThan(20);
  // Nuxt が設定のファイルに用意する関数
  await Bun.write(
    join(app, 'guide-nuxt.d.ts'),
    'declare const defineNuxtConfig: (config: { modules: string[] }) => object;',
  );
  const result = await run([
    'node',
    'node_modules/typescript/bin/tsc',
    '--noEmit',
    '--strict',
    '--skipLibCheck',
    '--target',
    'es2024',
    '--module',
    'preserve',
    '--moduleResolution',
    'bundler',
    '--jsx',
    'react-jsx',
    '--types',
    'node,react',
    'guide-nuxt.d.ts',
    ...files,
  ]);
  expect(result).toMatchObject({ code: 0, out: '' });
}, 60_000);
