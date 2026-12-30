/**
 * 2 つの版の、機能を何も使わないアプリを代わる代わる開き、開くまでの時間とメモリーを比べる。
 *
 *     bun bench/size/open.ts <前> <後> [回数]
 *
 * 画面が無ければ xvfb-run で。size.ts と同じ所で組み立てる。main には入れない。
 */
import { appendFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

import type { pack as Pack, programIn as ProgramIn } from '../../packages/webview/src/index';

const OWN = import.meta.dir;
const ROOT = join(OWN, '../..');
const OUT = join(OWN, 'out');
const [before0 = 'v0.1.0', after0 = 'origin/main', count = '20'] = process.argv.slice(2);
const TIMES = Number(count);
const names = ['before', 'after'] as const;
type Name = (typeof names)[number];
/** script と painted は開くまでのミリ秒、memory は全部の、ownMemory はウィンドウのプログラムだけの MB */
const KEYS = ['script', 'painted', 'memory', 'ownMemory', 'processes'] as const;
type Said = { script: number; painted: number } & Partial<Record<(typeof KEYS)[number], number>>;

const page = join(OUT, 'open-page');
await rm(page, { recursive: true, force: true });
await Bun.build({ entrypoints: [join(OWN, 'open/index.html')], outdir: page, minify: true });
await Bun.write(join(page, 'icon.png'), Bun.file(join(OWN, 'open/icon.png')));
await Bun.write(
  join(page, 'manifest.webmanifest'),
  Bun.file(join(OWN, 'open/manifest.webmanifest')),
);

async function build(name: Name, commit: string): Promise<string> {
  const tree = join(OUT, `open-${name}`);
  await rm(tree, { recursive: true, force: true });
  await Bun.$`git worktree prune`.cwd(ROOT);
  await Bun.$`git worktree add --quiet --detach ${tree} ${commit}`.cwd(ROOT);
  const env = {
    ...process.env,
    CARGO_TARGET_DIR: join(OUT, 'target'),
    MISE_TRUSTED_CONFIG_PATHS: OUT,
  };
  await Bun.$`bun install --frozen-lockfile --ignore-scripts`.cwd(tree).env(env).quiet();
  await Bun.$`bun packages/webview/host.ts`.cwd(tree).env(env).quiet();
  // 新しい版の webview は、pwa が書き出したものも使う
  await Bun.$`bun packages/pwa/pack.ts`.cwd(tree).env(env).quiet();
  await Bun.$`bun packages/webview/pack.ts`.cwd(tree).env(env).quiet();
  const made = (await import(join(tree, 'packages/webview/dist/index.js'))) as {
    pack: typeof Pack;
    programIn: typeof ProgramIn;
  };
  // Mac は Apple シリコン用だけ。0.1.0 は、言わないと Intel との両対応になる
  const mac = process.platform === 'darwin' ? { mac: 'arm64' as const } : {};
  const outdir = join(OUT, `open-app-${name}`);
  await rm(outdir, { recursive: true, force: true });
  return made.programIn(
    await made.pack({ page, outdir, id: `io.example.bench${name}`, version: '1.0.0', ...mac }),
  );
}
const built: Record<Name, string> = {
  before: await build('before', before0),
  after: await build('after', after0),
};

type Process = { id: number; parent: number; name: string };
async function processes(): Promise<Process[]> {
  if (process.platform === 'win32') {
    const text =
      await Bun.$`powershell -NoProfile -Command ${'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress'}`.text();
    const all = JSON.parse(text) as { ProcessId: number; ParentProcessId: number; Name: string }[];
    return all.map((one) => ({ id: one.ProcessId, parent: one.ParentProcessId, name: one.Name }));
  }
  const text = await Bun.$`ps -Ao pid=,ppid=,comm=`.text();
  return text
    .trim()
    .split('\n')
    .map((line) => {
      const [, id, parent, name] = /^\s*(\d+)\s+(\d+)\s+(.*)$/u.exec(line) ?? [];
      return { id: Number(id), parent: Number(parent), name: name ?? '' };
    });
}
/** そのプログラムと、そこから出たもの全部。Mac の WebView は親が違うので、開く前には無かったものを数える */
function familyOf(root: number, all: Process[], before: ReadonlySet<number>): number[] {
  const under = (id: number): number[] => [
    id,
    ...all.filter(({ parent }) => parent === id).flatMap((one) => under(one.id)),
  ];
  const web =
    process.platform === 'darwin'
      ? all.filter(({ id, name }) => name.includes('com.apple.WebKit') && !before.has(id))
      : [];
  return [...new Set([...under(root), ...web.map(({ id }) => id)])];
}
/** 使っているメモリ（MB）。ほかと分け合う分は、Linux では人数で割り、Mac と Windows では入れない */
async function memoryOf(ids: number[]): Promise<number> {
  if (process.platform === 'linux') {
    const all = await Promise.all(
      ids.map(async (id) => {
        const text = await Bun.file(`/proc/${String(id)}/smaps_rollup`)
          .text()
          .catch(() => '');
        return Number(/^Pss:\s+(\d+)/mu.exec(text)?.[1] ?? 0) / 1024;
      }),
    );
    return all.reduce((sum, one) => sum + one, 0);
  }
  if (process.platform === 'darwin') {
    const all = await Promise.all(
      ids.map(async (id) => {
        const text = await Bun.$`sudo footprint ${id}`.nothrow().quiet().text();
        const [, much, unit] = /Footprint: ([\d.]+) (KB|MB|GB)/u.exec(text) ?? [];
        if (much === undefined) throw new Error(`footprint: ${text.slice(0, 300)}`);
        return Number(much) * ({ KB: 1 / 1024, GB: 1024 }[unit ?? ''] ?? 1);
      }),
    );
    return all.reduce((sum, one) => sum + one, 0);
  }
  const text =
    await Bun.$`powershell -NoProfile -Command ${'Get-CimInstance Win32_PerfRawData_PerfProc_Process | Select-Object IDProcess,WorkingSetPrivate | ConvertTo-Json -Compress'}`.text();
  const all = JSON.parse(text) as { IDProcess: number; WorkingSetPrivate: number }[];
  return (
    all
      .filter((one) => ids.includes(one.IDProcess))
      .reduce((sum, one) => sum + one.WorkingSetPrivate, 0) /
    1024 /
    1024
  );
}

async function once(name: Name, kind: string, at: number, weighs: boolean): Promise<Said> {
  const folder = join(OUT, 'said');
  await mkdir(folder, { recursive: true });
  const path = join(folder, `${kind}-${name}-${String(at)}.json`);
  await Bun.write(path, 'x');
  const before = new Set((weighs ? await processes() : []).map(({ id }) => id));
  const start = Date.now();
  const app = Bun.spawn([built[name], path], { stdio: ['ignore', 'ignore', 'inherit'] });
  const end = start + 180_000;
  let text = '';
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
  while (!text.startsWith('{"')) {
    if (Date.now() > end || app.exitCode !== null)
      throw new Error(`${name} wrote nothing (${String(app.exitCode)}): ${text.slice(0, 80)}`);
    await Bun.sleep(50);
    text = await Bun.file(path)
      .text()
      .catch(() => '');
  }
  const said = JSON.parse(text) as Said;
  const found: Said = {
    ...said,
    script: said.script - start,
    painted: said.painted - start,
  };
  if (weighs) {
    await Bun.sleep(3000);
    const ids = familyOf(app.pid, await processes(), before);
    found.memory = await memoryOf(ids);
    found.processes = ids.length;
    found.ownMemory = await memoryOf([app.pid]);
  }
  app.kill();
  await app.exited;
  await Bun.sleep(process.platform === 'win32' ? 1500 : 300);
  return found;
}
/** 代わる代わる。順番の得が片方に寄らないように、先に開くほうも入れ替える。最初の 1 回ずつは捨てる */
async function rounds(kind: string, times: number, weighs: boolean): Promise<Record<Name, Said[]>> {
  const found: Record<Name, Said[]> = { before: [], after: [] };
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
  for (let at = 0; at <= times; at += 1)
    // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
    for (const name of at % 2 === 0 ? names : names.toReversed()) {
      const said = await once(name, kind, at, weighs);
      if (at > 0) found[name].push(said);
    }
  return found;
}
const start = await rounds('start', TIMES, false);
const memory = await rounds('memory', 10, true);
/** そのプロセスが今までに使った CPU の時間（ミリ秒） */
const usedCpu = async (id: number): Promise<number> => {
  const text = await Bun.file(`/proc/${String(id)}/stat`).text();
  const parts = text.slice(text.lastIndexOf(')') + 2).split(' ');
  return (Number(parts[11]) + Number(parts[12])) * 10;
};
/**
 * 開いて 5 秒たってから 30 秒、何もしていないアプリが使った CPU の時間（ミリ秒）。Linux だけ。
 * ウィンドウのプログラムだけの分と、WebView も合わせた分
 */
async function idle(name: Name): Promise<{ own: number; all: number }> {
  const path = join(OUT, 'said', `idle-${name}.json`);
  await Bun.write(path, 'x');
  const app = Bun.spawn([built[name], path], { stdio: ['ignore', 'ignore', 'ignore'] });
  await Bun.sleep(5000);
  const ids = familyOf(app.pid, await processes(), new Set());
  const read = (): Promise<number[]> => Promise.all(ids.map(usedCpu));
  const first = await read();
  await Bun.sleep(30_000);
  const took = (await read()).map((one, at) => one - (first[at] ?? 0));
  app.kill();
  await app.exited;
  return { own: took[ids.indexOf(app.pid)] ?? Number.NaN, all: took.reduce((x, y) => x + y, 0) };
}
if (process.platform === 'linux')
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
  for (const name of [...names, ...names, ...names])
    console.warn(`idle ${name}`, JSON.stringify(await idle(name)));
const middle = (list: number[]): string => {
  const sorted = list.toSorted((one, other) => one - other);
  const pick = (part: number): string =>
    (sorted[Math.round((sorted.length - 1) * part)] ?? Number.NaN).toFixed(1);
  return `${pick(0.5)}（${pick(0.25)}〜${pick(0.75)}、全体 ${pick(0)}〜${pick(1)}）`;
};
const cell = (from: Record<Name, Said[]>, name: Name, key: (typeof KEYS)[number]): string =>
  middle(from[name].map((one) => one[key] ?? Number.NaN));
const table = [
  `### ${process.platform}-${process.arch}: ${before0} と ${after0}（中央値）`,
  '',
  '| | 前 | 後 |',
  '| --- | --- | --- |',
  ...KEYS.map((key) => {
    const from = key === 'script' || key === 'painted' ? start : memory;
    return `| ${key} | ${cell(from, 'before', key)} | ${cell(from, 'after', key)} |`;
  }),
  '',
].join('\n');
console.warn(table);
console.warn(JSON.stringify({ start, memory }));
const summary = process.env['GITHUB_STEP_SUMMARY'];
if (summary !== undefined) await appendFile(summary, table);
