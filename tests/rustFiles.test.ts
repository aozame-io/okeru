/** Rust のファイルの長さ。TypeScript の max-lines と同じ 300 行まで（空行も説明も数える）。clippy には無いので、ここで見る */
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
      const bytes = isThere ? await source.bytes() : new Uint8Array();
      return { file, lines: bytes.reduce((count, byte) => (byte === 10 ? count + 1 : count), 0) };
    }),
);

test('Rust のファイルは 300 行まで', () => {
  const long = all.filter(({ lines }) => lines > MOST);
  expect(long).toEqual([]);
});
