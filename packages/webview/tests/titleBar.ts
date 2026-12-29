/** The mouse of a person on a title bar that the page has painted (sample/titleBar.ts). */
import { join } from 'node:path';

import { picture } from './hands';
import { ends, found, make } from './made';

const { platform } = process;
type Said = { next: string; mouse: number[]; scale: number } & Record<string, unknown>;
type Bounds = { state: string; x: number; y: number; width: number; height: number };
type Area = { visible: boolean; said: number[]; bar: number[] };

async function press(mouse: readonly number[], scale: number, times: number): Promise<void> {
  // A Mac counts as the page does
  const at = mouse.map((side) => Math.round(platform === 'darwin' ? side : side * scale));
  const [fromX = 0, fromY = 0, x = 0, y = 0] = at;
  if (platform === 'darwin')
    await Bun.$`swift ${join(import.meta.dir, 'mouse.swift')} ${at} ${times}`.quiet();
  else if (platform === 'win32') {
    const script = `Add-Type -Path '${join(import.meta.dir, 'mouse.cs')}'; [Mouse]::Press(${at.join(', ')}, ${String(times)})`;
    await Bun.$`powershell -NoProfile -Command ${script}`.quiet();
  } else if (fromX === x && fromY === y)
    await Bun.$`xdotool mousemove ${x} ${y} sleep 0.3 click --repeat ${times} --delay 80 1`.quiet();
  else {
    const way = Array.from({ length: 10 }, (_, step) => [
      'mousemove',
      String(Math.round(fromX + ((x - fromX) * (step + 1)) / 10)),
      String(Math.round(fromY + ((y - fromY) * (step + 1)) / 10)),
      'sleep',
      '0.04',
    ]);
    await Bun.$`xdotool mousemove ${fromX} ${fromY} sleep 0.3 mousedown 1 sleep 0.3 ${way.flat()} mouseup 1`.quiet();
  }
}

/** What was not as it should be. */
export async function barProblems(env: Record<string, string> = {}): Promise<unknown[]> {
  await using made = await make([], env, { display_override: ['window-controls-overlay'] });
  const file = join(made.folder, 'bar.txt');
  await Bun.write(file, 'first');
  const app = made.open(file);
  const steps = [
    'drag',
    'twice',
    ...(platform === 'darwin' ? [] : ['upper', 'maximize', 'restore', 'minimize']),
    'close',
  ];
  const isAt =
    (name: string) =>
    (what: object): what is Said =>
      'next' in what && what.next === name;
  const said = await steps.reduce<Promise<Said | undefined>>(async (before, name) => {
    await before;
    console.error(`okeru-webview: ${name}`);
    const now = await found(file, isAt(name));
    await press(now.mouse, now.scale, name === 'twice' ? 2 : 1);
    if (name !== 'close') await Bun.write(file, 'go');
    return now;
  }, Promise.resolve(undefined));
  console.error(Bun.inspect(said, { depth: 9 }));
  const { first, drag, twice, high, none, upper, ...others } = said as unknown as Record<
    string,
    Bounds & Area & { inside: number[]; told: number }
  >;
  const isNear = (one = Number.NaN, other = Number.NaN, far = 3): boolean =>
    Math.abs(one - other) <= far;
  const wide = first?.inside[0] ?? 0;
  const [x = 0, width = 0, height] = first?.said ?? [];
  const right = platform === 'darwin' ? 0 : 138;
  const checks = {
    // No more than an edge that nobody sees
    'the system paints a bar': (first?.height ?? 0) - (first?.inside[1] ?? 0) < 14,
    'the area': first?.visible === true && height === 32 && isNear(x + width + right, wide),
    'the variables': first?.said.every((side, at) => isNear(side, first.bar[at])) === true,
    'the buttons of a Mac': platform === 'darwin' ? x > 60 && x < 110 : x === 0,
    // It goes with the mouse only once that has moved a little
    drag: isNear(drag?.x, (first?.x ?? 0) + 60, 10) && isNear(drag?.y, (first?.y ?? 0) + 40, 10),
    twice: twice?.state === 'maximized',
    high: high?.said[2] === 48 && high.bar[2] === 48,
    none: none?.visible === false && none.told === 2,
    ...(platform === 'darwin'
      ? {}
      : {
          upper: isNear(upper?.height, (drag?.height ?? 0) + 30),
          maximize: others['maximize']?.state === 'maximized',
          restore: others['restore']?.state === 'normal',
          minimize: others['minimize']?.state === 'minimized',
        }),
    close: await ends(app),
  };
  const wrong = Object.entries(checks).flatMap(([name, isRight]) => (isRight ? [] : [name]));
  if (wrong.length > 0) await picture('bar');
  return wrong.map((name) => ({ bar: name }));
}
