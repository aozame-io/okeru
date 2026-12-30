/**
 * Rust の決まりのうち、clippy にも ast-grep にも書けないもの。
 *
 * - 長さは、TypeScript の max-lines と同じ 300 行まで（空行も説明も数える）
 * - `#[derive(…)]` は名前の順に並べる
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
