/**
 * webview の大きさが、main に入った変更ごとにどう増えたかを測る。
 *
 *     bun bench/size/size.ts [始まり（既定 v0.1.0）] [終わり（既定 origin/main）]
 *
 * packages/webview を変えたコミットを古い順にたどり、それぞれのウィンドウをこの OS で組み立てて、
 * ほぼ空のアプリ（page/）にする。このブランチだけの道具で、main には入れない。
 */
import { appendFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const OWN = import.meta.dir;
const ROOT = join(OWN, '../..');
const OUT = join(OWN, 'out');
const TREE = join(OUT, 'tree');
const [from = 'v0.1.0', to = 'origin/main'] = process.argv.slice(2);

type Row = { what: string; window: number; installer: number; installed: number };
const lines = (text: string): string[] => text.split('\n').filter((line) => line !== '');

async function measure(commit: string): Promise<Row> {
  await Bun.$`git -C ${TREE} checkout --quiet --force ${commit}`;
  const env = {
    ...process.env,
    CARGO_TARGET_DIR: join(OUT, 'target'),
    MISE_TRUSTED_CONFIG_PATHS: OUT,
  };
  await Bun.$`bun install --frozen-lockfile --ignore-scripts`.cwd(TREE).env(env).quiet();
  await Bun.$`bun packages/webview/host.ts`.cwd(TREE).env(env).quiet();
  await Bun.$`bun packages/webview/pack.ts`.cwd(TREE).env(env).quiet();
  const sizes =
    await Bun.$`bun ${join(OWN, 'one.ts')} ${join(TREE, 'packages/webview')} ${join(OUT, 'app')}`.quiet();
  const what = (await Bun.$`git log -1 --format=%s ${commit}`.text()).trim();
  return { what, ...(JSON.parse(sizes.stderr.toString()) as Omit<Row, 'what'>) };
}

await rm(TREE, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await Bun.$`git worktree prune`.cwd(ROOT);
await Bun.$`git worktree add --quiet --detach ${TREE} ${from}`.cwd(ROOT);
const commits = lines(
  await Bun.$`git log --first-parent --reverse --format=%H ${`${from}..${to}`} -- packages/webview`
    .cwd(ROOT)
    .text(),
);
const rows: Row[] = [];
// oxlint-disable-next-line no-restricted-syntax -- 前の分のビルドを使い回すので、1 つずつ順に作る
for (const commit of [from, ...commits]) {
  const row = await measure(commit);
  rows.push(row);
  console.warn(JSON.stringify(row));
}
const mb = (bytes: number): string => (bytes / 1e6).toFixed(3);
const grown = (bytes: number): string => `${bytes < 0 ? '−' : '+'}${mb(Math.abs(bytes))}`;
const table = [
  `### ${process.platform}-${process.arch}（MB。かっこは 1 つ前からの増え方）`,
  '',
  '| 変更 | ウィンドウ本体 | インストーラー | インストール後 |',
  '| --- | --- | --- | --- |',
  ...rows.map((row, at) => {
    const last = rows[at - 1] ?? row;
    const cells = (['window', 'installer', 'installed'] as const).map(
      (key) => `${mb(row[key])}（${grown(row[key] - last[key])}）`,
    );
    return `| ${at === 0 ? from : row.what} | ${cells.join(' | ')} |`;
  }),
  '',
].join('\n');
console.warn(table);
const summary = process.env['GITHUB_STEP_SUMMARY'];
if (summary !== undefined) await appendFile(summary, table);
