import { afterEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { withTags } from '../../core/src/app/head';
import type { Manifest } from '../../core/src/app/manifest';
import { readPng, writePng, type Picture } from '../../core/src/picture/png';
import { manifest, png } from '../e2e/site';
import { finish, type FinishOptions } from '../src/finish';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((folder) => rm(folder, { recursive: true })));
});

/** プロジェクトのフォルダと、その中のビルド後のフォルダ dist */
async function project(files: Record<string, string | Uint8Array>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'okeru-app-'));
  made.push(root);
  await mkdir(join(root, 'dist'));
  await Promise.all(
    Object.entries(files).map(async ([name, body]) => {
      await mkdir(join(root, name, '..'), { recursive: true });
      await writeFile(join(root, name), body);
    }),
  );
  return root;
}
const run = (root: string, options: FinishOptions = {}): ReturnType<typeof finish> =>
  finish(join(root, 'dist'), { root, ...options });
const iconsIn = async (root: string): Promise<string[]> => {
  const { icons = [] } = await manifestIn(root);
  return icons.map(({ src }) => src);
};
const manifestIn = async (root: string): Promise<Manifest> =>
  JSON.parse(await readFile(join(root, 'dist/manifest.webmanifest'), 'utf8')) as Manifest;
async function failing(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    return String(error);
  }
  return '';
}

/** まん中に `reach` の割合だけ赤い四角がある絵。まわりは透明 */
function square(size: number, reach: number): Uint8Array {
  const dots = new Uint8Array(size * size * 4);
  const edge = (size * (1 - reach)) / 2;
  // oxlint-disable-next-line no-restricted-syntax -- 100 万を超える点を回るので、点ごとに関数を呼ばない
  for (let at = 0; at < size * size; at += 1) {
    const inside = [at % size, Math.floor(at / size)].every((n) => n >= edge && n < size - edge);
    if (inside) dots.set([255, 0, 0, 255], at * 4);
  }
  return writePng({ width: size, height: size, dots });
}
const dot = ({ width, dots }: Picture, x: number, y: number): number[] =>
  [...dots.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)] as number[];
const page = '<!doctype html><html><head><title>A &amp; B</title></head><body></body></html>';

describe('画像 1 枚から', () => {
  test('icon.png を置くだけで、名前・アイコン・リンクがそろう', async () => {
    const root = await project({ 'public/icon.png': square(512, 1), 'dist/index.html': page });
    const { warnings } = await run(root);
    expect(warnings).toEqual([expect.stringContaining('the app is called "A & B"') as string]);
    const { name, display, icons = [] } = await manifestIn(root);
    expect([name, display]).toEqual(['A & B', 'standalone']);
    expect(icons.map(({ sizes, purpose }) => [sizes, purpose])).toEqual([
      ['192x192', undefined],
      ['512x512', undefined],
      ['512x512', 'maskable'],
    ]);
    const html = await readFile(join(root, 'dist/index.html'), 'utf8');
    [
      '<link rel="icon" href="/favicon.ico" sizes="48x48">',
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
      '<meta name="apple-mobile-web-app-title" content="A &amp; B">',
    ].forEach((part) => {
      expect(html).toContain(part);
    });
    // インストールのときにだけ要るものは、全員には配らない
    const worker = await readFile(join(root, 'dist/sw.js'), 'utf8');
    expect(worker).toContain('./icon-192.');
    expect(worker).not.toContain('./icon-maskable-512.');
    expect(worker).not.toContain('./apple-touch-icon.png');
  });

  test('透明なところがある絵は、切られない大きさにして背景の色を敷く', async () => {
    const root = await project({ 'public/icon.png': square(512, 0.9) });
    await run(root, { manifest: { name: 'x', background_color: '#00f' } });
    const { icons = [] } = await manifestIn(root);
    const file = icons.find(({ purpose }) => purpose === 'maskable')?.src ?? '';
    const picture = readPng(await readFile(join(root, 'dist', file)));
    expect(dot(picture, 0, 0)).toEqual([0, 0, 255, 255]);
    expect(dot(picture, 256, 256)).toEqual([255, 0, 0, 255]);
    // 直径 80% の円に四角の角まで入る: 一辺は 512 × 0.8 ÷ √2 = 290
    const red = Array.from({ length: 512 }, (_, x) => dot(picture, x, 256)).filter(
      ([value]) => value === 255,
    );
    expect(Math.abs(red.length - 290)).toBeLessThanOrEqual(2);
  });

  test('全面の絵は、端の色を伸ばす', async () => {
    const root = await project({ 'public/icon.png': png(512) });
    await run(root, { manifest: { name: 'x', background_color: '#00f' } });
    const { icons = [] } = await manifestIn(root);
    const file = icons.find(({ purpose }) => purpose === 'maskable')?.src ?? '';
    expect(dot(readPng(await readFile(join(root, 'dist', file))), 0, 0)).toEqual([
      128, 128, 128, 255,
    ]);
  });

  test('絵が変わると名前も変わり、前の絵のアイコンは消える。同じ絵なら同じ版のまま', async () => {
    const root = await project({ 'public/icon.png': square(512, 1), 'dist/index.html': page });
    const first = await run(root);
    const before = await iconsIn(root);
    const again = await run(root);
    expect(again.id).toBe(first.id);
    await writeFile(join(root, 'public/icon.png'), square(512, 0.5));
    await run(root);
    const after = await iconsIn(root);
    expect(after).toHaveLength(3);
    const names = await readdir(join(root, 'dist'));
    before.forEach((src) => {
      expect(names).not.toContain(src);
    });
    after.forEach((src) => {
      expect(names).toContain(src);
    });
  });

  test('自分で用意したものは残し、足りないものだけを作る', async () => {
    const mine = png(180);
    const root = await project({
      'logo.png': square(512, 1),
      'dist/apple-touch-icon.png': mine,
      'dist/big.png': png(512),
    });
    const icons = [{ src: 'big.png', sizes: '512x512', purpose: 'maskable' }];
    await run(root, { icon: 'logo.png', manifest: { name: 'x', icons } });
    const { icons: said = [] } = await manifestIn(root);
    expect(said.filter(({ purpose }) => purpose === 'maskable')).toEqual(icons);
    expect(said).toHaveLength(3);
    const kept = await readFile(join(root, 'dist/apple-touch-icon.png'));
    expect(kept.equals(mine)).toBe(true);
  });

  test('使えない絵は、理由と直し方を言って止まる', async () => {
    const root = await project({
      'small.png': png(100),
      'a.svg': '<svg/>',
      'cut.png': square(512, 1).slice(0, 200),
    });
    const icon = (name: string): Promise<string> =>
      failing(run(root, { icon: name, manifest: { name: 'x' } }));
    expect(await icon('small.png')).toContain('100x100. It has to be square');
    expect(await icon('a.svg')).toContain('cannot be made of');
    expect(await icon('cut.png')).toContain('cannot be made of');
    expect(await icon('none.png')).toContain('cannot be read');
  });

  test('iOS の起動画面を作り、どのページにもつなぐ', async () => {
    const root = await project({ 'public/icon.png': square(512, 1), 'dist/index.html': page });
    await run(root, { splash: { dark: '#000' }, manifest: { name: 'x' } });
    const html = await readFile(join(root, 'dist/index.html'), 'utf8');
    const links = [...html.matchAll(/apple-touch-startup-image" href="\/([^"]+)"/gu)];
    expect(links.length).toBeGreaterThan(40);
    const names = await readdir(join(root, 'dist'));
    links.forEach(([, name = '']) => {
      expect(names).toContain(name);
    });
    const dark = readPng(await readFile(join(root, 'dist/apple-splash-dark-1206x2622.png')));
    expect([dark.width, dark.height, ...dot(dark, 0, 0)]).toEqual([1206, 2622, 0, 0, 0, 255]);
    expect(dot(dark, 603, 1311)).toEqual([255, 0, 0, 255]);
  }, 60_000);
});

describe('ページの head', () => {
  const tags = [
    { tag: 'link', attributes: { rel: 'icon', href: '/a' } },
    { tag: 'meta', attributes: { name: 'theme-color', content: '#fff' } },
  ] as const;

  test('もう書いてあるものには触らない', () => {
    const own = "<head><link href=x rel='shortcut icon'><META NAME=theme-color content=red></head>";
    expect(withTags(own, tags)).toBe(own);
    expect(withTags('<head><!-- <link rel="icon"> --></head>', tags)).toContain('href="/a"');
  });

  test('</head> を省いたページにも、文字コードの後ろに入れる', () => {
    expect(withTags('<!doctype html><meta charset=utf-8><p>', tags)).toStartWith(
      '<!doctype html><meta charset=utf-8><link',
    );
    expect(withTags('<p>a part</p>', tags)).toBe('<p>a part</p>');
  });

  test('コメントの終わりは、ブラウザと同じに読む', () => {
    const icon = '<link rel="icon" href="/own">';
    expect(withTags(`<head><!-->${icon}</head>`, tags)).not.toContain('href="/a"');
    expect(withTags(`<head></head><!-- ${icon}`, tags)).toContain('href="/a"');
  });

  test('コメントやスクリプトの中の文字は、タグと見なさない', () => {
    const added = withTags('<head></head>', tags).slice('<head>'.length, -'</head>'.length);
    const pages: [string, string][] = [
      ['<head><script>const page = "<head></head>"</script>', '</head>'],
      ['<head><script>const page = "<link rel=icon>"</script>', '</head>'],
      ['<!-- <head></head> --><head>', '</head>'],
      ['<head><title>What </head> is for</title>', '</head>'],
      ['<head><STYLE media="a">a::after { content: "</head>" }</Style>', '</head>'],
      ['<!-- <head> --><!doctype html><meta charset=utf-8>', '<script>"</head>"</script>'],
    ];
    pages.forEach(([before, after]) => {
      expect(withTags(before + after, tags)).toBe(before + added + after);
    });
  });

  test('閉じていないタグやコメントが並んでいても、すぐ終わる', () => {
    const started = performance.now();
    ['<!--', '<link', '<head', '<meta charset', '<script', '<script>', '<title></title'].forEach(
      (part) => {
        withTags(part.repeat(100_000), tags);
      },
    );
    expect(performance.now() - started).toBeLessThan(2000);
  });

  test('相対の base では、ページの場所から数える', async () => {
    const root = await project({ 'public/icon.png': png(512), 'dist/a/b/index.html': page });
    await run(root, { base: '', manifest: { name: 'x' } });
    expect(await readFile(join(root, 'dist/a/b/index.html'), 'utf8')).toContain(
      'href="../../manifest.webmanifest"',
    );
  });
});

describe('manifest の、止めずに教えること', () => {
  const cases: [string, Partial<Manifest>, string][] = [
    ['色ではない色', { theme_color: '#12' }, 'not a colour'],
    ['画像の無いスクリーンショット', { screenshots: [{ src: 'x.png' }] }, 'x.png is not in'],
    [
      '小さいスクリーンショット',
      { screenshots: [{ src: 'icon-192.png', sizes: '192x192' }] },
      'is not shown',
    ],
    ['scope の外のショートカット', { shortcuts: [{ name: 'a', url: '/b' }] }, 'outside `scope`'],
    [
      'POST でないファイルの共有',
      { share_target: { action: './', params: { files: { name: 'f', accept: '*/*' } } } },
      "method 'POST'",
    ],
    [
      '点の無い拡張子',
      { file_handlers: [{ action: './', accept: { 'text/plain': 'txt' } }] },
      "Write '.txt'",
    ],
    ['使えない protocol', { protocol_handlers: [{ protocol: 'tea', url: './?%s' }] }, 'web+tea'],
  ];
  cases.forEach(([name, wrong, message]) => {
    test(name, async () => {
      const root = await project({
        'dist/icon-192.png': png(192),
        'dist/icon-512.png': png(512),
      });
      const { warnings } = await run(root, { base: '/app/', manifest: { ...manifest, ...wrong } });
      expect(warnings.join('\n')).toContain(message);
    });
  });

  test('壊れた JSON は、ファイルの名前を言って止まる', async () => {
    const root = await project({ 'dist/manifest.json': '{ "name": }' });
    expect(await failing(run(root))).toContain('manifest.json is not valid JSON');
  });

  test('ページが別の manifest をつないでいたら教える', async () => {
    const root = await project({
      'public/icon.png': png(512),
      'dist/index.html': '<head><title>x</title><link rel="manifest" href="/old.json"></head>',
    });
    const { warnings } = await run(root);
    expect(warnings.join('\n')).toContain('links the manifest /old.json');
  });
});
