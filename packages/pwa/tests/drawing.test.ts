/** どの形式の絵からもアイコンを作れるか。pictures/ の絵は sharp で作った 600x600 で、左が赤、右が青 */
import { afterEach, describe, expect, test } from 'bun:test';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Manifest } from '../../core/src/app/manifest';
import { type Drawing, drawingOf } from '../../core/src/picture/drawing';
import { type Picture, readPng } from '../../core/src/picture/png';
import { png } from '../e2e/site';
import { finish, type FinishOptions } from '../src/finish';

const PICTURES = join(import.meta.dir, '../../core/tests/pictures');
const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((folder) => rm(folder, { recursive: true })));
});
async function project(files: Record<string, string | Uint8Array> = {}): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'okeru-drawing-'));
  made.push(root);
  await mkdir(join(root, 'dist'));
  await Promise.all(Object.entries(files).map(([name, body]) => Bun.write(join(root, name), body)));
  return root;
}
const svg = (inside: string, size = '0 0 100 100'): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${size}">${inside}</svg>`;
const drawn = async (text: string | Uint8Array): Promise<Drawing> => {
  const root = await project({ 'icon.svg': text });
  return drawingOf(join(root, 'icon.svg'), root);
};
const dot = ({ width, dots }: Picture, x: number, y: number): number[] => {
  const at = (y * width + x) * 4;
  return [...dots.subarray(at, at + 4)];
};
/** どの色に近いか。圧縮で少し変わる */
const near = ([red = 0, , blue = 0, alpha]: number[]): string =>
  alpha === 0 ? 'clear' : red > blue ? 'red' : 'blue';

describe('絵の形式', () => {
  test.each(['half.webp', 'half.avif', 'half.gif'])('%s を読む', async (name) => {
    const { whole, colours } = await drawingOf(join(PICTURES, name), PICTURES);
    expect([whole.width, whole.height]).toEqual([600, 600]);
    expect([near(dot(whole, 10, 300)), near(dot(whole, 590, 300))]).toEqual(['red', 'blue']);
    // Display P3 の絵の色を、sRGB として見せない
    expect(colours.map((part) => part.name)).toEqual(name === 'half.gif' ? [] : ['iCCP']);
  });

  test('JPEG は、撮ったときの向きに直す', async () => {
    const { whole, colours } = await drawingOf(join(PICTURES, 'turned.jpg'), PICTURES);
    expect([near(dot(whole, 300, 10)), near(dot(whole, 300, 590))]).toEqual(['red', 'blue']);
    expect(colours).toHaveLength(1);
  });

  test('拡張子が中身と違っても読む', async () => {
    const webp = await readFile(join(PICTURES, 'half.webp'));
    const { whole } = await drawn(webp);
    expect(whole.width).toBe(600);
  });

  test('SVG は大きさごとに描き、正方形でなければ、まわりを透明にする', async () => {
    // 幅 1/64 の線は、大きい絵から縮めるとにじむ。64x64 で描けば、ちょうど 1 つの点になる
    const { at } = await drawn(svg('<path fill="#f00" d="M32 0h1v64h-1z"/>', '0 0 64 64'));
    expect([31, 32, 33].map((x) => dot(at(64), x, 5)[3])).toEqual([0, 255, 0]);
    const wide = await drawn(svg('<rect width="100" height="50" fill="#f00"/>', '0 0 100 50'));
    const small = wide.at(100);
    expect([small.width, small.height]).toEqual([100, 100]);
    expect([dot(small, 50, 10)[3], dot(small, 50, 50)]).toEqual([0, [255, 0, 0, 255]]);
    // 半透明の色が暗くならない
    const half = await drawn(svg('<rect width="100" height="100" fill="#f00" opacity=".5"/>'));
    expect(dot(half.at(48), 9, 9).slice(0, 3)).toEqual([255, 0, 0]);
  });

  test('読めない絵は、理由と直し方を言う', async () => {
    const wrong: [string, string][] = [
      [svg('<text>A</text>'), 'Turn the text into paths'],
      [svg('<foreignObject><p>A</p></foreignObject>'), 'only a browser draws'],
      [svg('<image href="a.png"/>'), 'another file'],
      ['<svg', 'cannot be made of'],
      ['hello', 'SVG, PNG, WebP, AVIF, JPEG or GIF'],
      ['', 'SVG, PNG, WebP, AVIF, JPEG or GIF'],
    ];
    await Promise.all(wrong.map(([text, message]) => expect(drawn(text)).rejects.toThrow(message)));
    await expect(drawingOf(join(PICTURES, 'print.jpg'), PICTURES)).rejects.toThrow('CMYK');
    // コメントの中や、Illustrator だけが読む部分は数えない
    const fine = '<!-- <text>A</text> --><foreignObject requiredExtensions="x"/>';
    const { sharpTo } = await drawn(svg(`${fine}<path d="M0 0h9v9z"/>`));
    expect(sharpTo).toBe(Infinity);
    const cut = await readFile(join(PICTURES, 'half.webp'));
    await expect(drawn(cut.subarray(0, 100))).rejects.toThrow('it is broken');
    // 壊れた絵のあとも、ほかの絵は読める
    const { whole } = await drawn(cut);
    expect(whole.width).toBe(600);
  });
});

describe('いちばんきれいな絵を選ぶ', () => {
  const page = '<!doctype html><html><head><title>A</title></head><body></body></html>';
  const run = async (
    files: Record<string, string | Uint8Array>,
    options: FinishOptions = {},
  ): Promise<{ root: string; warnings: string[] }> => {
    const root = await project({ ...files, 'dist/index.html': page });
    const { warnings } = await finish(join(root, 'dist'), {
      root,
      manifest: { name: 'x' },
      ...options,
    });
    return { root, warnings };
  };
  const firstOf = async (root: string): Promise<Picture> => {
    const text = await readFile(join(root, 'dist/manifest.webmanifest'), 'utf8');
    const { icons = [] } = JSON.parse(text) as Manifest;
    return readPng(await readFile(join(root, 'dist', icons[0]?.src ?? '')));
  };
  const red = svg('<rect width="100" height="100" fill="#f00"/>');

  test('SVG があれば SVG、無ければいちばん大きい絵。どれを使ったかも言う', async () => {
    const webp = await readFile(join(PICTURES, 'half.webp'));
    const all = await run({
      'public/icon.png': png(1024),
      'public/icon.svg': red,
      'public/icon.webp': webp,
    });
    expect(all.warnings).toEqual([
      expect.stringContaining(
        'made of icon.svg, the finest picture, and not of icon.png, icon.webp',
      ),
    ] as string[]);
    expect(dot(await firstOf(all.root), 9, 9)).toEqual([255, 0, 0, 255]);
    const { root } = await run({ 'public/icon.png': png(512), 'public/icon.webp': webp });
    expect(near(dot(await firstOf(root), 9, 9))).toBe('red');
    expect(dot(await firstOf(root), 9, 9)).not.toEqual([128, 128, 128, 255]);
  });

  test('使えない絵は飛ばして、理由を言う。名前で指した絵は、いつもそれを使う', async () => {
    const files = {
      'public/icon.svg': svg('<text>A</text>'),
      'public/icon.png': png(512),
      'public/icon.gif': png(100),
    };
    const { root, warnings } = await run(files);
    expect(dot(await firstOf(root), 9, 9)).toEqual([128, 128, 128, 255]);
    expect(warnings.join('\n')).toContain('Turn the text into paths');
    expect(warnings.join('\n')).toContain('100x100');
    const named = await run({ ...files, 'public/icon.svg': red }, { icon: 'public/icon.png' });
    expect(named.warnings).toEqual([]);
    expect(dot(await firstOf(named.root), 9, 9)).toEqual([128, 128, 128, 255]);
  });

  test('選ばなかった絵も、全員には配らない', async () => {
    const both = { 'icon.svg': red, 'icon.png': png(512) };
    const { root } = await run(
      Object.fromEntries(
        Object.entries(both).flatMap(([name, body]) => [
          [`public/${name}`, body],
          [`dist/${name}`, body],
        ]),
      ),
    );
    const worker = await readFile(join(root, 'dist/sw.js'), 'utf8');
    const build = /^const BUILD = (.+);$/mu.exec(worker)?.[1] ?? '';
    const { files } = JSON.parse(build) as { files: { path: string; later?: true }[] };
    const later = files.filter((file) => file.later === true).map(({ path }) => path);
    expect(later).toEqual(expect.arrayContaining(['./icon.svg', './icon.png']) as string[]);
  });
});

test('pictures/ の絵だけで、アプリができる', async () => {
  const root = await project({ 'dist/index.html': '<head><title>A</title></head>' });
  await cp(join(PICTURES, 'half.avif'), join(root, 'public/icon.avif'));
  await finish(join(root, 'dist'), { root });
  expect(await Bun.file(join(root, 'dist/favicon.ico')).exists()).toBe(true);
});
