/** 公開する形に固めた物を、使う人と同じように入れて動かす。フォルダを写すだけでは、files の書き忘れに気づけない */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { cp, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { writeTypes } from '../../webview/types';
import { exports as entries, name as packageName, version } from '../package.json';
import { codeIn } from './guide';
import { manifest, png } from './site';

const PACKAGE = join(import.meta.dir, '..');
const DOCS = join(PACKAGE, '../../docs');
const BUN = process.execPath;
const CLI = 'node_modules/@okeru/pwa/dist/cli.js';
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
  const file = join(app, 'okeru.tgz');
  const packed = await run([BUN, 'pm', 'pack', '--cwd', PACKAGE, '--filename', file, '--quiet']);
  expect(packed).toMatchObject({ code: 0 });
  expect(await run([BUN, 'add', file])).toMatchObject({ code: 0 });
}, 120_000);
afterAll(async () => {
  await rm(app, { recursive: true, force: true });
});

test('依存を 1 つも連れてこない', async () => {
  const okeru = JSON.parse(
    await readFile(join(app, 'node_modules/@okeru/pwa/package.json'), 'utf8'),
  ) as { dependencies?: unknown; peerDependencies?: unknown };
  expect(okeru.dependencies).toBeUndefined();
  expect(okeru.peerDependencies).toBeUndefined();
});

test('すべての入口が、import でも require でも読める', async () => {
  const names = Object.keys(entries)
    .filter((entry) => !entry.endsWith('.json') && !entry.endsWith('-sw.js'))
    .map((entry) => entry.replace('.', packageName));
  const code = `const { createRequire } = await import('node:module');
      const require = createRequire(process.cwd() + '/x.js');
      for (const name of ${JSON.stringify(names)}) { await import(name); require(name); }
      require.resolve('@okeru/pwa/cleanup-sw.js'); require('@okeru/pwa/package.json');`;
  expect(await run([BUN, '-e', code])).toMatchObject({
    code: 0,
    out: '',
  });
}, 60_000);

test('CLI がフォルダを仕上げ、使い方と間違いを短く言う', async () => {
  const dist = await builtFolder();
  expect(await run([BUN, CLI, 'dist', '--offline', 'index.html'])).toMatchObject({ code: 0 });
  expect(await readFile(join(dist, 'sw.js'), 'utf8')).toStartWith('const BUILD = ');
  await rm(join(dist, 'sw.js'));
  expect(await run([BUN, CLI])).toMatchObject({ code: 0 });
  expect(await readFile(join(dist, 'sw.js'), 'utf8')).toContain('"offline":"./"');
  expect(await run([BUN, CLI, 'clean', 'dist'])).toMatchObject({ code: 0 });
  expect(await readFile(join(dist, 'sw.js'), 'utf8')).toContain('unregister');

  const right = await run([BUN, CLI, 'doctor', 'dist', '--worker', 'sw.js']);
  expect(right.code).toBe(0);
  expect(right.out).toContain('! sw.js is the one of `okeru clean`');
  await rm(join(dist, 'sw.js'));
  const wrong = await run([BUN, CLI, 'doctor']);
  expect(wrong).toMatchObject({ code: 1, error: '' });
  expect(wrong.out).toContain('✗ ');
  const other = await run([BUN, CLI, 'doctor', '--splash']);
  expect(other).toMatchObject({ code: 1, out: '' });
  expect(other.error).toContain('not --splash');

  expect(await run([BUN, CLI, '--version'])).toEqual({
    code: 0,
    out: `${version}\n`,
    error: '',
  });
  const help = await run([BUN, CLI, '--help']);
  expect(help).toMatchObject({ code: 0, error: '' });
  expect(help.out).toContain('--offline');
  const typo = await run([BUN, CLI, 'dist', '--ofline', 'index.html']);
  expect(typo.code).toBe(1);
  expect(typo.error).toContain('--ofline');
  expect(typo.error).not.toContain('    at ');
}, 60_000);

test('PNG でない絵からも、ほかに何も入れずにアイコンを作る', async () => {
  const pictures = join(PACKAGE, 'tests/pictures');
  const dist = await builtFolder();
  await rm(join(dist, 'manifest.webmanifest'));
  await Bun.write(
    join(app, 'art.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M1 1h7v7H1z"/></svg>',
  );
  const all = ['art.svg', ...['half.webp', 'half.avif'].map((name) => join(pictures, name))];
  await all.reduce(async (before, icon) => {
    await before;
    expect(await run([BUN, CLI, 'dist', '--icon', icon])).toMatchObject({ code: 0 });
    const names = await readdir(dist);
    expect(names.filter((name) => /^icon-512\.\w+\.png$/u.test(name))).toHaveLength(1);
  }, Promise.resolve());
}, 60_000);

test('bunx で okeru として動く', async () => {
  expect(await run([BUN, '--bun', 'x', '--no-install', 'okeru', '--version'])).toMatchObject({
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
      BUN,
      'check',
      '--no-script',
      '--noEmit',
      '--strict',
      '--skipLibCheck',
      '--exactOptionalPropertyTypes',
      '--target',
      'es2024',
      '--lib',
      'es2024,dom,dom.iterable',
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
  // 訳のコードは原文と同じ（tests/guide.test.ts）なので、英語だけを見る
  const folders = await Promise.all(
    ['pwa', 'webview'].map(async (guide) => {
      const names = await readdir(join(DOCS, guide), { recursive: true });
      return names.filter((name) => name.endsWith('.md')).map((name) => join(DOCS, guide, name));
    }),
  );
  const pages = [
    join(PACKAGE, 'README.md'),
    join(PACKAGE, '../webview/README.md'),
    ...folders.flat(),
  ];
  const written = await Promise.all(
    pages.map(async (page) => {
      const names = codeIn(await readFile(page, 'utf8')).map(async ({ language, code }, at) => {
        // ワーカーに足すコードはモジュールではなく、画面の型とも合わない
        if (!['ts', 'tsx', 'js'].includes(language) || code.startsWith('// my-worker.js'))
          return [];
        const name = `guide-${relative(PACKAGE, page).replaceAll(/\W+/gu, '-')}-${String(at)}.${language === 'tsx' ? 'tsx' : 'ts'}`;
        await Bun.write(join(app, name), code);
        return [name];
      });
      const all = await Promise.all(names);
      return all.flat();
    }),
  );
  const files = written.flat();
  // 窓のページのコードには、窓の型も要る
  const webview = join(PACKAGE, '../webview');
  const installed = join(app, 'node_modules/@okeru/webview');
  await Promise.all([
    writeTypes(join(installed, 'dist')),
    Bun.write(join(installed, 'package.json'), Bun.file(join(webview, 'package.json'))),
  ]);
  expect(files.length).toBeGreaterThan(20);
  // Nuxt が設定のファイルに用意する関数
  await Bun.write(
    join(app, 'guide-nuxt.d.ts'),
    'declare const defineNuxtConfig: (config: { modules: string[] }) => object;',
  );
  // 使う人の所では @types/bun にある
  await Bun.write(
    join(app, 'guide-bun.d.ts'),
    `declare module 'bun:test' {
      export const test: (name: string, task: () => Promise<void>) => void;
      export const expect: (value: unknown) => { toBe: (wanted: unknown) => void };
    }
    declare module 'bun:sqlite' {
      export class Database {
        constructor(file: string);
        run(sql: string, values?: unknown[]): object;
        query(sql: string): { all: (...values: unknown[]) => unknown[] };
      }
    }`,
  );
  // オフラインの試験の書き方のページ。@playwright/test を入れて確かめる代わりに、使う所だけを書く
  await Bun.write(
    join(app, 'guide-playwright.d.ts'),
    `declare module '@playwright/test' {
      type Page = {
        goto: (url: string) => Promise<void>;
        reload: () => Promise<void>;
        evaluate: (task: () => Promise<void>) => Promise<void>;
        locator: (selector: string) => object;
      };
      type Given = { page: Page; context: { setOffline: (is: boolean) => Promise<void> } };
      export const defineConfig: (config: object) => object;
      export const test: (name: string, task: (given: Given) => Promise<void>) => void;
      export const expect: (value: object) => { toBeVisible: () => Promise<void> };
    }`,
  );
  // ターミナルのページ。xterm.js も、使う所だけを書く
  await Bun.write(
    join(app, 'guide-xterm.d.ts'),
    `declare module '@xterm/xterm' {
      export class Terminal {
        cols: number;
        rows: number;
        loadAddon(addon: object): void;
        open(parent: HTMLElement): void;
        focus(): void;
        write(data: string | Uint8Array, done?: () => void): void;
        onData(listener: (text: string) => void): object;
        onResize(listener: (size: { cols: number; rows: number }) => void): object;
      }
    }
    declare module '@xterm/addon-fit' {
      export class FitAddon {
        fit(): void;
      }
    }
    declare module '@xterm/xterm/css/xterm.css';`,
  );
  // Rust のページの関数。ビルドが Rust から書き出す物と同じ形
  await Bun.write(
    join(app, 'guide-helper.d.ts'),
    `declare module '@okeru/helper' {
      type Options = { signal?: AbortSignal | undefined };
      type Bytes = ReadableStream<Uint8Array<ArrayBuffer>>;
      export const countLines: (file: FileSystemHandle, empty: boolean, options?: Options) => Promise<number>;
      export const upper: (text: Bytes, options?: Options) => Promise<Bytes>;
      export const onConfirm: (handler: (question: string) => boolean | Promise<boolean>) => () => void;
    }`,
  );
  const result = await run([
    BUN,
    'check',
    '--no-script',
    '--noEmit',
    '--strict',
    '--skipLibCheck',
    '--target',
    'es2024',
    '--lib',
    'es2024,dom,dom.iterable,dom.asynciterable',
    '--module',
    'preserve',
    '--moduleResolution',
    'bundler',
    '--jsx',
    'react-jsx',
    '--types',
    'node,react',
    'guide-nuxt.d.ts',
    'guide-bun.d.ts',
    'guide-playwright.d.ts',
    'guide-xterm.d.ts',
    'guide-helper.d.ts',
    ...files,
  ]);
  expect(result).toMatchObject({ code: 0, out: '' });
}, 60_000);
