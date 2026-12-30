import { afterEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { detect } from '../../core/src/app/detect';
import type { Manifest } from '../../core/src/app/manifest';
import { manifest, png } from '../e2e/site';
import { finish, type FinishOptions } from '../src/finish';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((folder) => rm(folder, { recursive: true })));
});

async function folderOf(files: Record<string, string | Uint8Array>): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'okeru-test-'));
  made.push(folder);
  await Promise.all(
    Object.entries(files).map(async ([name, body]) => {
      await mkdir(join(folder, name, '..'), { recursive: true });
      await writeFile(join(folder, name), body);
    }),
  );
  return folder;
}
const icons = { 'icon-192.png': png(192), 'icon-512.png': png(512) };
/** startPwa() を呼ぶアプリの印 */
const app = { 'app.js': 'okeru:build' };
const page = '<html><head></head><body></body></html>';

type Written = { files: { path: string; asked?: string[]; later?: true }[] };
async function buildIn(folder: string): Promise<Written> {
  const text = await readFile(join(folder, 'sw.js'), 'utf8');
  return JSON.parse(text.slice('const BUILD = '.length, text.indexOf(';\n'))) as Written;
}

describe('finish', () => {
  test('head のタグを省いたページにも、始めるためのファイルをつなぐ', async () => {
    const folder = await folderOf({
      ...icons,
      'index.html': '<!doctype html><title>x</title><p>x',
      'about.html': '<!doctype html><html lang=ja><meta charset=utf-8><p>x',
    });
    await finish(folder, { manifest });
    const start = '<script src="/okeru-start.js" defer></script>';
    expect(await readFile(join(folder, 'index.html'), 'utf8')).toContain(start);
    expect(await readFile(join(folder, 'about.html'), 'utf8')).toContain(start);
  });

  test('ページに manifest をつなぎ、開くための名前と一緒にファイルを並べる', async () => {
    const folder = await folderOf({
      ...icons,
      ...app,
      'index.html': page,
      'about.html': page,
      'a b/index.html': page,
    });
    await finish(folder, { manifest, base: '/app/' });
    expect(await readFile(join(folder, 'index.html'), 'utf8')).toContain(
      '<link rel="manifest" href="/app/manifest.webmanifest" crossorigin="use-credentials">',
    );
    const { files } = await buildIn(folder);
    expect(files.map(({ path, asked }) => [path, asked])).toEqual([
      ['./a%20b/', ['./a%20b/', './a%20b', './a%20b/index.html']],
      ['./about.html', ['./about', './about.html']],
      ['./app.js', undefined],
      ['./icon-192.png', undefined],
      ['./icon-512.png', undefined],
      ['./', ['./', './index.html']],
      ['./manifest.webmanifest', undefined],
    ]);
  });

  test('中身が同じなら何度かけても同じ版、変われば別の版になる', async () => {
    const folder = await folderOf({ ...icons, 'index.html': page });
    const first = await finish(folder, { manifest });
    const second = await finish(folder, { manifest });
    expect(second.id).toBe(first.id);
    await writeFile(join(folder, 'new.js'), '');
    const third = await finish(folder, { manifest });
    expect(third.id).not.toBe(first.id);
  });

  test('使わない機能のコードはワーカーに入れず、どちらのワーカーも重くしない', async () => {
    const folder = await folderOf({ ...icons, 'index.html': page });
    const size = async (options: FinishOptions): Promise<number> => {
      await finish(folder, { manifest, ...options });
      return gzipSync(await readFile(join(folder, 'sw.js'))).length;
    };
    const plain = await size({});
    // 超えたら、足したコードが全部のアプリに要るものかを見直してから上げる
    expect(plain).toBeLessThan(5300);
    const others: FinishOptions[] = [
      { keep: { '/api/*': 'network-first' } },
      { resend: ['/api/messages'] },
      { visited: ['/articles/*'] },
      { pages: { '/boards/*': 'index.html' } },
      { offline: { '/boards/*': 'index.html' } },
      { ignore: ['/api/*'] },
    ];
    // oxlint-disable-next-line no-restricted-syntax -- 同じフォルダに順に書く
    for (const options of others) {
      // oxlint-disable-next-line no-await-in-loop -- 同じフォルダに順に書く
      const more = await size(options);
      expect(more).toBeGreaterThan(plain + 1500);
      expect(more).toBeLessThan(7900);
    }
  });

  test('配らないファイルと、外すと言われたファイルは入れない', async () => {
    const folder = await folderOf({
      ...icons,
      ...app,
      'a.js.map': '',
      _headers: '',
      '404.html': page,
      'big.mp4': '',
    });
    await finish(folder, { manifest, leaveOut: (path) => path.endsWith('.mp4') });
    const { files } = await buildIn(folder);
    expect(files.map(({ path }) => path)).toEqual([
      './app.js',
      './icon-192.png',
      './icon-512.png',
      './manifest.webmanifest',
    ]);
  });

  test('5 MB を超えるファイルは使ってから残し、needs に書いたものは最初から残す', async () => {
    const big = new Uint8Array(6_000_000);
    const files = { ...icons, ...app, 'a/run.wasm': big, 'movie.mp4': big };
    const later = async (needs: string[]): Promise<string[]> => {
      const folder = await folderOf(files);
      const { warnings } = await finish(folder, { manifest, needs });
      const build = await buildIn(folder);
      const found = build.files.filter((file) => file.later === true).map(({ path }) => path);
      // 残さないものは、どう書けば残るかも教える
      found.forEach((path) => {
        const ending = path.slice(path.lastIndexOf('.'));
        expect(warnings.some((line) => line.includes(`\`needs\`: '/*${ending}'`))).toBe(true);
      });
      return found;
    };
    expect(await later([])).toEqual(['./a/run.wasm', './movie.mp4']);
    expect(await later(['/*.wasm'])).toEqual(['./movie.mp4']);
    expect(await later(['/a/run.wasm', '/movie.mp4'])).toEqual([]);
  });

  test('needs がどのファイルにも合わないか、/ で始まらなければ止まる', async () => {
    const said = async (needs: string): Promise<string> => {
      try {
        await finish(await folderOf({ ...icons, ...app }), { manifest, needs: [needs] });
        return '';
      } catch (error) {
        return String(error);
      }
    };
    expect(await said('/*.wasm')).toContain('no file that is kept fits /*.wasm');
    expect(await said('*.js')).toContain('starts with /');
    // 点は、どんな文字でもよいという意味ではない
    expect(await said('/app-js')).toContain('no file that is kept fits');
  });

  test('書き換えたファイルの古い圧縮版は消し、残る圧縮版も入れない', async () => {
    const folder = await folderOf({
      ...icons,
      'index.html': page,
      'index.html.br': '',
      'a.js': '',
      'a.js.gz': '',
      'sw.js': '',
      'sw.js.br': '',
    });
    await finish(folder, { manifest });
    const names = await readdir(folder);
    expect(names).not.toContain('index.html.br');
    expect(names).not.toContain('sw.js.br');
    expect(names).toContain('a.js.gz');
    const { files } = await buildIn(folder);
    expect(files.map(({ path }) => path)).not.toContain('./a.js.gz');
  });

  test('つながらないときのページを、名前と数から選ぶ', async () => {
    const chosen = async (...names: string[]): Promise<string | undefined> => {
      const files = Object.fromEntries(names.map((name) => [name, page]));
      const { offline } = await finish(await folderOf({ ...icons, ...files }), { manifest });
      return offline;
    };
    expect(await chosen('index.html', '404.html')).toBe('index.html');
    expect(await chosen('index.html', '200.html')).toBe('200.html');
    expect(await chosen('index.html', '200.html', 'offline.html')).toBe('offline.html');
    // React Router と TanStack Start が書き出す、どのアドレスでも使えるページ
    expect(await chosen('index.html', '__spa-fallback.html', 'about.html')).toBe(
      '__spa-fallback.html',
    );
    expect(await chosen('_shell.html')).toBe('_shell.html');
    expect(await chosen('index.html', 'about.html')).toBeUndefined();
  });

  test('別のフォルダのファイルを、配る場所の名前で入れる', async () => {
    const folder = await folderOf({ ...icons });
    const other = await folderOf({ 'chunks/a.js': '' });
    await finish(folder, { manifest, also: { '/_next/static/': other } });
    const { files } = await buildIn(folder);
    expect(files.map(({ path }) => path)).toContain('./_next/static/chunks/a.js');
  });
});

describe('detect', () => {
  const found = async (files: Record<string, string>): Promise<unknown> => {
    const root = await folderOf(files);
    try {
      return JSON.parse(JSON.stringify(await detect(root)).replaceAll(`${root}/`, '')) as unknown;
    } catch (error) {
      return (error as Error).message;
    }
  };
  const nextBuild = (config: object): Record<string, string> => ({
    '.next/required-server-files.json': JSON.stringify({ config }),
  });

  test('ビルドしたフォルダを 1 つに決める', async () => {
    expect(await found({ 'dist/index.html': '' })).toEqual({ folder: 'dist' });
    expect(await found({ 'dist/client/a.js': '', 'dist/server/entry.mjs': '' })).toEqual({
      folder: 'dist/client',
    });
    expect(await found({ 'dist/index.js': '' })).toContain('no built app');
    expect(await found({ 'dist/index.html': '', 'out/index.html': '' })).toContain('dist, out');
  });

  test('Next.js は、ビルドの記録から決める', async () => {
    expect(await found(nextBuild({ output: 'export', basePath: '/app' }))).toEqual({
      folder: 'out',
      base: '/app/',
    });
    expect(await found({ ...nextBuild({ basePath: '' }), 'out/index.html': '' })).toEqual({
      folder: 'public',
      base: '/',
      also: { '_next/static': '.next/static' },
    });
  });
});

describe('manifest の検査', () => {
  const cases: [string, Manifest, string][] = [
    ['名前が無い', { ...manifest, name: '' }, 'has no name'],
    ['ブラウザの中で開く', { ...manifest, display: 'browser' }, '`display` has to be'],
    ['start_url が scope の外', { ...manifest, start_url: '/', scope: '/app/' }, 'outside `scope`'],
    ['アイコンが無い', { ...manifest, icons: [] }, 'there are no icons'],
    [
      'アイコンの大きさが違う',
      { ...manifest, icons: [{ src: 'icon-192.png', sizes: '512x512' }] },
      'is 192x192, but',
    ],
    [
      'アイコンのファイルが無い',
      { ...manifest, icons: [{ src: 'x.png', sizes: '192x192' }] },
      'not in the folder',
    ],
  ];
  cases.forEach(([name, wrong, message]) => {
    test(`${name}と止まる`, async () => {
      const folder = await folderOf({ ...icons });
      let said = '';
      try {
        await finish(folder, { manifest: wrong });
      } catch (error) {
        said = String(error);
      }
      expect(said).toContain(message);
    });
  });

  test('maskable のアイコンが無いことは、止めずに教える', async () => {
    const { warnings } = await finish(await folderOf({ ...icons, ...app }), { manifest });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("purpose 'maskable'");
  });
});
