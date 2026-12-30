import { badgeProblems } from './badge';

const CDB = String.raw`C:\Program Files (x86)\Windows Kits\10\Debuggers\x64\cdb.exe`;
async function stacks(): Promise<void> {
  const ask = `Get-CimInstance Win32_Process -Filter "ParentProcessId=${process.pid}" | ForEach-Object { "$($_.ProcessId) $($_.Name)" }`;
  const listed = await Bun.$`powershell -NoProfile -Command ${ask}`.text();
  const all = listed.trim().split(/\r?\n/u);
  console.error('STUCK', all);
  const titles =
    'Get-Process | Where-Object MainWindowTitle | ForEach-Object { "$($_.Id) $($_.MainWindowTitle)" }';
  console.error('TITLES', await Bun.$`powershell -NoProfile -Command ${titles}`.text());
  const pid = all.find((line) => !/powershell|conhost/u.test(line))?.split(' ')[0] ?? '';
  const said =
    await Bun.$`${CDB} -pv -p ${pid} -y ${String.raw`srv*C:\symbols*https://msdl.microsoft.com/download/symbols`} -c ${'~*k 60;qd'}`
      .nothrow()
      .quiet();
  console.error(said.stdout.toString(), said.stderr.toString());
}
async function problems(): Promise<unknown[]> {
  try {
    return await badgeProblems();
  } catch (error) {
    return [String(error)];
  }
}
const END = Date.now() + 18 * 60_000;
const run = async (count: number, stuck: number): Promise<void> => {
  if (stuck === 3 || Date.now() > END) return;
  const began = Date.now();
  const timer = setTimeout(() => void stacks(), 95_000);
  const said = await problems();
  clearTimeout(timer);
  console.error(`BADGE ${count} ${Date.now() - began} ${JSON.stringify(said)}`);
  await run(count + 1, stuck + (said.length === 0 ? 0 : 1));
};
await run(1, 0);
