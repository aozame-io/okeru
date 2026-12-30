import { join } from 'node:path';

import { ends, found, make } from './made';

const OLD =
  '--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required';
const isEnd = (what: object): what is object => 'next' in what;
await using made = await make();
const [one = '', two = ''] = ['one.txt', 'two.txt'].map((name) => join(made.folder, name));
const show = (file: string, env: Record<string, string>): Bun.Subprocess =>
  Bun.spawn([made.program, file], {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, LOCALAPPDATA: join(made.folder, 'data'), ...env },
  });
const comes = async (file: string): Promise<string> => {
  const began = Date.now();
  try {
    await found(file, isEnd);
    return `came after ${String(Date.now() - began)}`;
  } catch (error) {
    return String(error);
  }
};
async function swap(count: number, isOpen: boolean, wait: number): Promise<void> {
  if (count === 0) return;
  await Promise.all([one, two].map((file) => Bun.write(file, 'first')));
  const before = show(one, { OKERU_ARGS: OLD });
  await comes(one);
  if (!isOpen) {
    await Bun.write(one, 'close');
    await ends(before);
    await Bun.sleep(wait);
  }
  const after = show(two, {});
  const said = await comes(two);
  console.error(
    `SWAP ${isOpen ? 'while open' : `closed ${String(wait)}`} ${said} exit ${String(after.exitCode)}`,
  );
  if (isOpen) {
    const titles =
      'Get-Process | Where-Object MainWindowTitle | ForEach-Object { "$($_.Id) $($_.MainWindowTitle)" }';
    const seen = await Bun.$`powershell -NoProfile -Command ${titles}`.text();
    console.error('TITLES', after.pid, seen.split(/\r?\n/u));
    after.kill();
  }
  await Promise.all([Bun.write(one, 'close'), Bun.write(two, 'close')]);
  await Promise.all([ends(before), ends(after)]);
  await Bun.sleep(5000);
  await swap(count - 1, isOpen, wait);
}
await swap(4, false, 0);
await swap(2, true, 0);
