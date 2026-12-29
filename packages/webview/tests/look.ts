/** Asks the system how it shows the window, after the page has changed it: `mise run test:look`. */
import { join } from 'node:path';

import { badgeProblems } from './badge';
import { glassProblems } from './glass';
import { goThrough, hands, picture, type Step } from './hands';
import { ends, found, make } from './made';
import { barProblems } from './titleBar';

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
  const { top, progress } = await found(file, isEnd);
  if (top !== 'NotAllowedError' || progress !== top) problems.push({ top, progress });
}
{
  await using made = await make();
  const file = join(made.folder, 'bounds.txt');
  await Bun.write(file, 'first');
  const app = made.open(file);
  await goThrough(file, [
    ['another', () => hands.press('a')],
    [
      'filled',
      async () => {
        const front = `tell application "System Events" to get {name, visible} of every process whose frontmost is true`;
        const windows = `tell application "System Events" to get {name, position, size, value of attribute "AXMain", value of attribute "AXFocused", value of attribute "AXMinimized"} of every window of (first process whose frontmost is true)`;
        const asked = async (what: string): Promise<string> => {
          const answer = await Bun.$`osascript -e ${what}`.nothrow().quiet();
          return answer.stdout.toString() + answer.stderr.toString();
        };
        const isPressed = async (): Promise<boolean> => {
          const text = await Bun.file(file).text();
          console.error('PROBE', text, await asked(front), await asked(windows));
          return text.includes('key ');
        };
        await isPressed();
        await hands.press('a');
        await Bun.sleep(4000);
        await isPressed();
        if (!(await isPressed())) {
          await hands.press('a');
          await Bun.sleep(6000);
          await isPressed();
        }
      },
    ],
  ]);
  const said = await found(file, isEnd);
  console.error(Bun.inspect(said, { depth: 9 }));
  const [before, after] = said['others'] as unknown[];
  if (before === undefined || !Bun.deepEquals(before, after)) problems.push({ before, after });
  // The system may put a window a dot beside it
  const expected: Record<string, Record<string, number | string>> = {
    small: { state: 'normal', width: 700, height: 500 },
    moved: { x: 120, y: 90, width: 700, height: 500 },
    further: { x: 150, y: 110 },
    other: { width: 650, height: 540 },
    maximized: { state: 'maximized' },
    back: { state: 'normal', x: 150, y: 110, width: 650, height: 540 },
    full: { state: 'fullscreen' },
    again: { state: 'normal', width: 650, height: 540 },
    minimized: { state: 'minimized' },
    shown: { state: 'normal' },
    left: { state: 'normal', width: 650, height: 540 },
  };
  Object.entries(expected).forEach(([name, wanted]) => {
    const got = said[name] as Record<string, unknown>;
    const isSo = Object.entries(wanted).every(([part, value]) =>
      typeof value === 'number' ? Math.abs(Number(got[part]) - value) <= 2 : got[part] === value,
    );
    if (!isSo) problems.push({ [name]: got, wanted });
  });
  const { size, bounds } = before as { size: number[]; bounds: { x: number; y: number } };
  const isThere = Math.abs(bounds.x - 60) <= 2 && Math.abs(bounds.y - 70) <= 2;
  if (!Bun.deepEquals(size, [420, 310]) || !isThere) problems.push({ opened: before });
  if (!(await ends(app))) problems.push('the app did not end after its windows had closed');
  // Each kind of window has its own place. The inside of it is kept, and the frame may be a little larger
  const [own, others] = (await Promise.all(
    ['window.json', 'windows.json'].map((name) => Bun.file(join(made.kept, name)).json()),
  )) as [{ width: number }, Record<string, { width: number }>];
  console.error(own, others);
  const isKept = (whole: number, inside = 0): boolean => inside <= whole && inside > whole - 30;
  if (!isKept(650, own.width) || !isKept(500, others['other.html']?.width))
    problems.push({ own, others });
  if (said['filled'] !== true) problems.push('a part of the page does not fill the screen');
  if (problems.length > 0) await picture('bounds');
}
problems.push(...(await badgeProblems()), ...(await glassProblems()), ...(await barProblems()));
if (problems.length === 0) console.error('okeru-webview: the window looks as it should');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
