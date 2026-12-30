/** Rust のファイルの長さ。TypeScript の max-lines と同じ 300 行まで（空行も説明も数える）。clippy には無いので、ここで見る */
import { expect, test } from 'bun:test';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const MOST = 300;

/**
 * 決まりを入れたとき（2026-12-30）に、もう超えていたもの。数は今の行数で、**増やさない**。分けて短くしたら数も下げ、300 行以下になったら消す。
 * 新しいファイルをここに足さない。
 */
const LEFT: Readonly<Record<string, number>> = {
  'examples/photo/ui/src/main.rs': 313,
  'packages/webview/host/src/app/log.rs': 376,
  'packages/webview/host/src/app/update.rs': 607,
  'packages/webview/host/src/computer/apps.rs': 422,
  'packages/webview/host/src/computer/network/macos.rs': 341,
  'packages/webview/host/src/computer/network/windows.rs': 362,
  'packages/webview/host/src/files.rs': 464,
  'packages/webview/host/src/files/disk.rs': 424,
  'packages/webview/host/src/files/disk/doing.rs': 354,
  'packages/webview/host/src/files/disk/reach.rs': 546,
  'packages/webview/host/src/files/disk/tests.rs': 844,
  'packages/webview/host/src/host.rs': 425,
  'packages/webview/host/src/host/asked.rs': 496,
  'packages/webview/host/src/host/connect.rs': 535,
  'packages/webview/host/src/host/fetch.rs': 544,
  'packages/webview/host/src/host/fetch/macos.rs': 398,
  'packages/webview/host/src/host/fetch/tests.rs': 488,
  'packages/webview/host/src/host/fetch/windows.rs': 432,
  'packages/webview/host/src/menus.rs': 742,
  'packages/webview/host/src/person/guide/macos.rs': 345,
  'packages/webview/host/src/person/sealed.rs': 434,
  'packages/webview/host/src/person/secrets.rs': 458,
  'packages/webview/host/src/programs.rs': 1045,
  'packages/webview/host/src/programs/helper.rs': 428,
  'packages/webview/host/src/programs/link.rs': 619,
  'packages/webview/host/src/programs/windows.rs': 448,
  'packages/webview/host/src/window/open.rs': 384,
  'packages/webview/host/src/window/recover.rs': 528,
  'packages/webview/host/src/window/system.rs': 403,
  'packages/webview/host/src/window/title_bar.rs': 417,
  'packages/webview/rust/macros/src/lib.rs': 366,
  'packages/webview/rust/src/stream.rs': 415,
  'packages/webview/rust/src/web.rs': 446,
};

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
const linesOf = new Map(all.map(({ file, lines }) => [file, lines]));

test('Rust のファイルは 300 行まで。前から長いものは、今より長くしない', () => {
  const long = all.filter(({ file, lines }) => lines > (LEFT[file] ?? MOST));
  expect(long).toEqual([]);
});

test('短くなったファイルの数は、一覧でも下げる', () => {
  const old = Object.entries(LEFT)
    .map(([file, was]) => ({ file, was, lines: linesOf.get(file) ?? 0 }))
    .filter(({ was, lines }) => lines < was || lines <= MOST);
  expect(old).toEqual([]);
});
