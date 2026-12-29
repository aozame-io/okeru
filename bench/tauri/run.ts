/** 2 つの窓を代わる代わる開いて測る: `bun bench/tauri/run.ts [回数]`。先に build.ts。画面が無ければ xvfb-run で。 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const OUT = join(import.meta.dir, 'out');
const TIMES = Number(process.argv[2] ?? 20);
type Built = Record<'okeru' | 'tauri' | 'electron', { program: string }>;
const built = (await Bun.file(join(OUT, 'built.json')).json()) as Built;
const names = ['okeru', 'tauri', 'electron'] as const;
type Name = (typeof names)[number];
/** script と painted は窓を開くまで、memory は MB、ほかはミリ秒 */
const KEYS = [
  'script',
  'painted',
  'memory',
  'processes',
  'ownMemory',
  'small',
  'large',
  'ask',
  'save',
  'writeMuch',
  'readMuch',
] as const;
type Said = Partial<Record<(typeof KEYS)[number], number>> & { error?: string };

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
  const app = Bun.spawn([built[name].program, path], { stdio: ['ignore', 'ignore', 'inherit'] });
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
  if (said.error !== undefined) throw new Error(`${name}: ${said.error}`);
  const found: Said = {
    ...said,
    script: (said.script ?? 0) - start,
    painted: (said.painted ?? 0) - start,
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
  const found: Record<Name, Said[]> = { okeru: [], tauri: [], electron: [] };
  // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
  for (let at = 0; at <= times; at += 1)
    // oxlint-disable-next-line no-restricted-syntax -- 1 つずつ順に測る
    for (const name of at % 2 === 0 ? names : names.toReversed()) {
      const said = await once(name, kind, at, weighs);
      if (at > 0) found[name].push(said);
    }
  return found;
}
const all = {
  start: await rounds('start', TIMES, false),
  memory: await rounds('memory', 5, true),
  all: await rounds('all', 5, false),
};
await Bun.write(join(OUT, 'result.json'), JSON.stringify(all, null, 1));
const middle = (list: number[]): string => {
  const sorted = list.toSorted((one, other) => one - other);
  const pick = (part: number): string =>
    (sorted[Math.round((sorted.length - 1) * part)] ?? Number.NaN).toFixed(2);
  return `${pick(0.5)} (${pick(0)}..${pick(1)})`;
};
const table = Object.entries(all).flatMap(([kind, found]) =>
  KEYS.filter((key) => found.okeru[0]?.[key] !== undefined).map((key) => ({
    what: `${kind} ${key}`,
    okeru: middle(found.okeru.map((one) => one[key] ?? Number.NaN)),
    tauri: middle(found.tauri.map((one) => one[key] ?? Number.NaN)),
    electron: middle(found.electron.map((one) => one[key] ?? Number.NaN)),
  })),
);
console.warn(Bun.inspect.table(table));
// 中央値だけでは分からない散らばりを見る
names.forEach((name) => {
  console.warn(`painted ${name}`, JSON.stringify(all.start[name].map((one) => one.painted)));
});
