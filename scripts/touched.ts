/**
 * PR や、版を上げた commit で変わったファイルから、試さなくてよいものを決める。ci.yml だけが使う。依存のパッケージは使わない。
 *
 *   bun scripts/touched.ts <比べる commit>   GITHUB_OUTPUT に次の 2 つ
 *                                           web:  ブラウザで動かす試験（packages/pwa と examples）が要るか
 *                                           rust: Rust の検査が要るか
 *
 * 比べる commit が空（ふつうの main への push）なら、いつも全部試す。ここで見落としても、main に入るときに分かるように。
 * 要らないと言えるのは、下の一覧の物だけが変わったとき。知らないファイルは「要る」にする。
 */
import { appendFile } from 'node:fs/promises';

import { sameMise } from './mise';

/** ブラウザの試験が使わない所。ci.yml とこのファイルは入れない（変えた PR では全部試す） */
const APART = [
  /^docs\//u,
  /^[^/]+\.md$/u,
  // 設定の読み方など、packages/pwa が取り込む所だけは除く（足りなければ tests/touched.test.ts が落ちる）
  /^packages\/webview\/(?!src\/(?:(?:about|options|texts)\.ts$|model\/))/u,
  /^packages\/mobile\/(?!src\/(?:(?:about|options|texts)\.ts$|model\/))/u,
  /^\.github\/workflows\/(?!ci\.yml$)/u,
  // デスクトップアプリだけのサンプル。ブラウザ用には作らない（scripts/examples.ts）
  /^examples\/(?:editor|photo)\//u,
];
const RUST = [
  /\.rs$/u,
  /(?:^|\/)Cargo\.(?:toml|lock)$/u,
  /(?:^|\/)(?:\.?clippy|\.?rustfmt|rust-toolchain)(?:\.toml)?$/u,
  /(?:^|\/)\.cargo\//u,
  // 検査の道具（@aozame/dev-tools）の版と設定
  /^(?:package\.json|bun\.lock|dev-tools\.config\.ts)$/u,
  /^\.github\/workflows\/ci\.yml$/u,
  /^scripts\/(?:touched|mise|apt|clippy|lint\/rust)\.ts$/u,
  /^scripts\/lint\/rust\//u,
];

/** 窓のタスク（packages/webview を作る・動かす）は、ブラウザの試験と関わらない */
const isWindowTask = (task: string) =>
  /build:webview|packages\/webview\/(?!tests packages)/u.test(task);

export function needed(
  files: string[],
  mise: { before: string; now: string },
): { web: boolean; rust: boolean } {
  const isSameMise = sameMise(mise.before, mise.now, isWindowTask);
  return {
    web: files.some(
      (file) => !(file === 'mise.toml' && isSameMise) && !APART.some((path) => path.test(file)),
    ),
    rust: files.some((file) => RUST.some((path) => path.test(file))),
  };
}

async function against(commit: string): Promise<{ web: boolean; rust: boolean }> {
  if (commit === '') return { web: true, rust: true };
  const [changed, before, now] = await Promise.all([
    // 名前を変えたファイルは、前の名前も見る
    Bun.$`git diff --name-only --no-renames -z ${commit} HEAD`.text(),
    Bun.$`git show ${`${commit}:mise.toml`}`.text(),
    Bun.file('mise.toml').text(),
  ]);
  return needed(
    changed.split('\0').filter((file) => file !== ''),
    { before, now },
  );
}

if (import.meta.main) {
  const found = await against(process.argv[2] ?? '');
  const lines = `web=${String(found.web)}\nrust=${String(found.rust)}\n`;
  const file = process.env['GITHUB_OUTPUT'];
  if (file !== undefined) await appendFile(file, lines);
  console.log(lines);
}
