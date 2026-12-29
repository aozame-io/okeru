/**
 * サイトに付ける日本語の書体（Noto Sans JP、SIL OFL 1.1）。`mise run site:build` が作る（soroe と同じ書体）。
 * 全部で 5 MB あるので、サイトに出てくる字だけを抜き出す。残りの字は、端末のフォントで出る。
 */
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import subsetFont from 'subset-font';

import { FONT_CSS } from './meta';

const FAMILY = 'Noto Sans JP Variable';
const SOURCE = fileURLToPath(import.meta.resolve('@fontsource-variable/noto-sans-jp/index.css'));
/** 字を集めるファイル */
const TEXTS = ['docs/ja/**/*.md', 'site/*.{ts,tsx}'];
const JAPANESE = /[\u3000-\u30FF\u3400-\u9FFF\uF900-\uFAFF\uFF01-\uFF60]/gu;

/** `U+3000-3002, U+4e00` → 含まれる符号位置 */
function codePoints(range: string): number[] {
  return range.split(',').flatMap((part) => {
    const [from = '', to = from] = part.trim().replace(/^U\+/iu, '').split('-');
    const start = Number.parseInt(from, 16);
    return Array.from({ length: Number.parseInt(to, 16) - start + 1 }, (_, i) => start + i);
  });
}

async function usedCharacters(root: string): Promise<Set<number>> {
  const files = await Promise.all(
    TEXTS.map((pattern) => Array.fromAsync(new Bun.Glob(pattern).scan({ cwd: root }))),
  );
  const texts = await Promise.all(files.flat().map((file) => Bun.file(join(root, file)).text()));
  const found = texts.flatMap((text) => text.match(JAPANESE) ?? []);
  return new Set(found.map((char) => char.codePointAt(0) ?? 0));
}

type Face = { font: Buffer; range: string };

/** `used` の字だけを抜き出した書体（太さは 400〜700）。紹介の動画（packages/pwa/e2e/film/fonts.ts）も使う */
export async function japaneseFaces(used: ReadonlySet<number>): Promise<Face[]> {
  // 元の CSS は、受け持つ字ごとにファイルが分かれている
  const css = await Bun.file(SOURCE).text();
  const pieces = css.matchAll(
    /@font-face\s*\{[^}]*url\((?<file>[^)]+)\)[^}]*unicode-range:\s*(?<range>[^;}]+)/gu,
  );
  const faces = await Promise.all(
    Array.from(pieces, async ({ groups }) => {
      const chars = codePoints(groups?.['range'] ?? '').filter((char) => used.has(char));
      if (chars.length === 0) return [];
      const whole = await Bun.file(join(dirname(SOURCE), groups?.['file'] ?? '')).bytes();
      const font = await subsetFont(Buffer.from(whole), String.fromCodePoint(...chars), {
        targetFormat: 'woff2',
        variationAxes: { wght: { min: 400, max: 700 } },
      });
      return [{ font, range: chars.map((char) => `U+${char.toString(16)}`).join(',') }];
    }),
  );
  return faces.flat();
}

/** `dist` に書体と CSS を書く。英字は Najimu の書体のまま。英語のページは CSS だけを読み、書体は取らない */
export async function writeJapaneseFont(root: string, dist: string): Promise<void> {
  const folder = join(dist, dirname(FONT_CSS));
  await mkdir(folder, { recursive: true });
  const used = await japaneseFaces(await usedCharacters(root));
  const faces = await Promise.all(
    used.map(async ({ font, range }) => {
      const name = `ja-${Bun.hash(font).toString(36)}.woff2`;
      await Bun.write(join(folder, name), font);
      return `@font-face{font-family:"${FAMILY}";font-weight:400 700;font-display:swap;src:url("${name}") format("woff2");unicode-range:${range}}\n`;
    }),
  );
  await Bun.write(join(folder, 'OFL.txt'), Bun.file(join(dirname(SOURCE), 'LICENSE')));
  await Bun.write(
    join(dist, FONT_CSS),
    `${faces.join('')}:root:lang(ja){--najimu-font:"Najimu Sans","${FAMILY}",system-ui,sans-serif;--najimu-font-mono:"Najimu Mono","${FAMILY}",ui-monospace,monospace}\n`,
  );
}
