/** Asks the system how it shows the window, after the page has changed it: `mise run test:look`. */
import { join } from 'node:path';

import { goThrough, type Step } from './hands';
import { found, make } from './made';

const { platform } = process;
const isEnd = (what: object): what is Record<string, unknown> =>
  'next' in what && what.next === 'end';
const problems: unknown[] = [];

// On Linux it is the desktop that keeps a window in front. Where there is one already, this ends by itself
await using desk =
  platform === 'linux' ? Bun.spawn(['openbox'], { stdio: ['ignore', 'ignore', 'ignore'] }) : null;
if (desk !== null) await Bun.sleep(1000);

/** Whether the window of the program stays in front of those of others. */
async function isOnTop(pid: string): Promise<boolean> {
  if (platform === 'darwin') {
    const layers = await Bun.$`swift ${join(import.meta.dir, 'layer.swift')} ${pid}`.text();
    return layers.split('\n').some((layer) => Number(layer) > 0);
  }
  if (platform === 'win32') {
    const script = `
      Add-Type -Namespace W -Name L -MemberDefinition '[DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int what);'
      ([W.L]::GetWindowLong((Get-Process -Id ${pid}).MainWindowHandle, -20) -band 8) -ne 0`;
    const said = await Bun.$`powershell -NoProfile -Command ${script}`.text();
    return said.trim() === 'True';
  }
  const windows = await Bun.$`xdotool search --sync --onlyvisible --pid ${pid}`.text();
  const state = await Bun.$`xprop -id ${windows.trim().split('\n').at(-1)} _NET_WM_STATE`.text();
  return state.includes('_NET_WM_STATE_ABOVE');
}

{
  await using made = await make(['top']);
  const file = join(made.folder, 'look.txt');
  await Bun.write(file, 'first');
  const pid = String(made.open(file).pid);
  const isTop =
    (name: string, expected: boolean): Step[1] =>
    async () => {
      const said = await isOnTop(pid);
      if (said !== expected) problems.push({ [name]: said });
      await Bun.write(file, 'go');
    };
  const steps = Object.entries({ before: false, top: true, notTop: false });
  await goThrough(
    file,
    steps.map(([name, expected]) => [name, isTop(name, expected)]),
  );
  await found(file, isEnd);
}
{
  await using made = await make();
  const file = join(made.folder, 'no-look.txt');
  await Bun.write(file, 'first');
  made.open(file);
  const { top } = await found(file, isEnd);
  if (top !== 'NotAllowedError') problems.push({ refused: top });
}
if (problems.length === 0) console.error('okeru-webview: the window looks as it should');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
