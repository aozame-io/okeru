/**
 * Rust の決まりのうち、clippy にも ast-grep にも書けないもの。
 *
 * - 長さは、TypeScript の max-lines と同じ 300 行まで（空行も説明も数える）
 * - `#[derive(…)]` は名前の順に並べる
 * - コメントは 1 行 140 文字まで（rustfmt の `wrap_comments` は、日本語の行を空白で切ってしまう）
 * - 関数・型・`impl` の前と、頭の `mod` のまとまりの後は、1 行空ける（`impl` の中は rustfmt が空ける）
 */
import { expect, test } from 'bun:test';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const MOST = 300;

const listed = await Bun.$`git ls-files -z --cached --others --exclude-standard -- '*.rs'`
  .cwd(ROOT)
  .text();
const all = await Promise.all(
  listed
    .split('\0')
    .filter((file) => file !== '')
    .map(async (file) => {
      const source = Bun.file(join(ROOT, file));
      const isThere = await source.exists();
      return { file, text: isThere ? await source.text() : '' };
    }),
);

test('Rust のファイルは 300 行まで', () => {
  const long = all
    .map(({ file, text }) => ({ file, lines: [...text.matchAll(/\n/gu)].length }))
    .filter(({ lines }) => lines > MOST);
  expect(long).toEqual([]);
});

/** `okeru::__::serde::Serialize` は `Serialize` として並べる */
const nameOf = (path: string) => path.replace(/^.*::/u, '');

test('derive は名前の順', () => {
  const mixed = all.flatMap(({ file, text }) =>
    [...text.matchAll(/#\[derive\((?<list>[^)]*)\)\]/gu)]
      .map((found) => (found.groups?.['list'] ?? '').split(',').map((one) => nameOf(one.trim())))
      .map((names) => names.filter((one) => one !== ''))
      .filter((names) => names.join(' ') !== names.toSorted().join(' '))
      .map((names) => ({ file, names })),
  );
  expect(mixed).toEqual([]);
});

/** ファイルと、行の番号と、その行 */
const linesWhere = (isWrong: (line: string, before: string) => boolean) =>
  all.flatMap(({ file, text }) => {
    const lines = text.split('\n');
    return lines
      .map((line, at) => ({ file, at: at + 1, line, before: lines[at - 1] ?? '' }))
      .filter(({ line, before }) => isWrong(line, before))
      .map(({ at, line }) => `${file}:${at} ${line}`);
  });

test('コメントは 1 行 140 文字まで', () => {
  expect(linesWhere((line) => /^\s*\/\//u.test(line) && line.length > 140)).toEqual([]);
});

const BIG =
  /^(?:pub(?:\([^)]*\))? )?(?:(?:const|async|unsafe|extern "[^"]*") )*(?:fn|struct|enum|union|trait|impl|macro_rules!)\b/u;
/** 説明（`///`）と属性（`#[…]`）は、下のものに付く */
const isAbove = (line: string) => /^(?:\/\/\/|#\[|\)\]| {4})/u.test(line);

test('関数・型・impl の前と、mod のまとまりの後は、1 行空ける', () => {
  expect(linesWhere((line, before) => before === '}' && line !== '')).toEqual([]);
  expect(
    linesWhere(
      (line, before) => /^(?:pub )?mod \w+;$/u.test(before) && /^(?:pub )?use /u.test(line),
    ),
  ).toEqual([]);
  const close = all.flatMap(({ file, text }) => {
    const lines = text.split('\n');
    return lines
      .map((line, at) => ({ line, above: lines.slice(0, at).findLast((one) => !isAbove(one)) }))
      .filter(({ line, above }) => BIG.test(line) && (above ?? '').endsWith(';'))
      .map(({ line }) => `${file} ${line}`);
  });
  expect(close).toEqual([]);
});
