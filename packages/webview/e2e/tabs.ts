/**
 * Opens several windows of one app, sends tabs from one to another, and takes a tab out of its window with the mouse, as a person does:
 * `mise run test:window -- tabs`.
 */
import { join } from 'node:path';

import type { Tabs } from './sample/tabs';
import { goThrough, type IsWaiting, picture, untilTaken } from './with/hands';
import { found, make } from './with/made';

const { platform } = process;
type Drag = { from: readonly number[]; to: readonly number[] };
type End = Tabs & { next: 'end' };
const isEnd = (what: object): what is End => 'next' in what && what.next === 'end';
const DRAGS = join(import.meta.dir, 'with/drag');

async function onLinux({ from: [x = 0, y = 0], to: [toX = 0, toY = 0] }: Drag, escapes: boolean) {
  const steps = [
    ...[1, 2, 3, 4].map((step) => [x + step * 5, y]),
    ...Array.from({ length: 12 }, (_, at) => [
      Math.round(x + ((toX - x) * (at + 1)) / 12),
      Math.round(y + ((toY - y) * (at + 1)) / 12),
    ]),
  ];
  await Bun.$`xdotool mousemove ${x} ${y} sleep 0.2 mousedown 1 sleep 0.2 ${steps.flatMap(([a, b]) => ['mousemove', String(a), String(b), 'sleep', '0.1'])} sleep 0.5`;
  if (escapes) await Bun.$`xdotool key Escape sleep 1`;
  await Bun.$`xdotool mouseup 1`;
}
async function drag(place: Drag, escapes: boolean): Promise<void> {
  const numbers = [...place.from, ...place.to].map((at) => Math.round(at));
  if (platform === 'darwin')
    await Bun.$`swift ${join(DRAGS, 'page.swift')} ${numbers} ${escapes ? ['escape'] : []}`;
  else if (platform === 'win32') {
    const script = `Add-Type -Path '${join(DRAGS, 'page.cs')}'; [Drag]::Run(${numbers.join(', ')}, $${String(escapes)})`;
    await Bun.$`powershell -NoProfile -Command ${script}`;
  } else await onLinux(place, escapes);
}

await using desk =
  platform === 'linux' ? Bun.spawn(['openbox'], { stdio: ['ignore', 'ignore', 'ignore'] }) : null;
if (desk !== null) await Bun.sleep(1000);
// The first drag begins in a window that is behind another one
await using made = await make([], {}, {}, () => ['--click-through']);
const file = join(made.folder, 'tabs.txt');
await Bun.write(file, 'first');
made.open(file);
const step =
  (escapes = false) =>
  async (isWaiting: IsWaiting) => {
    const said = (await Bun.file(file).json()) as { drag: Drag };
    console.error(said.drag);
    await untilTaken(isWaiting, () => drag(said.drag, escapes));
  };
await goThrough(file, [
  ['over', step()],
  ['out', step()],
  ['inside', step()],
  ['escape', step(true)],
]);
const { opened, out, ...said } = await found(file, isEnd);
console.error(Bun.inspect({ opened, out, ...said }, { depth: 9 }));
const isNear = (got: number | undefined, wanted: number, by: number): boolean =>
  Math.abs((got ?? Number.NaN) - wanted) <= by;
const problems: unknown[] = [];
const expected = {
  arrived: { text: '書きかけ', name: 'tabs.txt', saved: 'by the other' },
  channel: 'hello',
  isHome: true,
  refused: 'InvalidStateError: Error: no room',
  listed: [true, false],
  titles: ['other', 'tabs'],
  failed: 'InvalidStateError: Error: no room',
  outside: 'TypeError',
  over: { tab: 'moved', to: 'other' },
  left: 1,
  gone: 'NotFoundError',
  inside: undefined,
  escape: undefined,
  lost: [0, 0, 0, 0],
  next: 'end',
};
if (!Bun.deepEquals(said, expected)) problems.push({ said, expected });
if (
  !isNear(opened.x, 480, 2) ||
  !isNear(opened.y, 60, 2) ||
  !isNear(opened.width, 420, 2) ||
  !isNear(opened.height, 300, 2)
)
  problems.push({ opened });
// The mouse is where it was let go, and the window begins there
if (
  !isNear(out.at?.left, out.to[0], 2) ||
  !isNear(out.at?.top, out.to[1], 2) ||
  !isNear(out.bounds.x, out.to[0], 3) ||
  !isNear(out.bounds.y, out.to[1], 3)
)
  problems.push({ out });
if (problems.length === 0)
  console.error('okeru-webview: a tab becomes a window, and goes to another');
else {
  await picture('tabs');
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
