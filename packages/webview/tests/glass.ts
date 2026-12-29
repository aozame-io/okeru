/** Whether what lies behind a transparent window is seen through it (sample/glass.ts). */
import { join } from 'node:path';

import { goThrough, hands, picture } from './hands';
import { found, make } from './made';

type Dot = readonly [x: number, y: number];
const { platform } = process;
const isGlass = (what: object): what is { dots: { red: Dot; clear: Dot }; scale: number } =>
  'dots' in what;

/** Red, green and blue of a dot of the screen. */
async function colour([x, y]: Dot, scale: number, folder: string): Promise<number[]> {
  const [left, top] = [Math.round(x * scale), Math.round(y * scale)];
  if (platform === 'win32') {
    const script = `Add-Type -AssemblyName System.Drawing; $p = New-Object System.Drawing.Bitmap 1,1; [System.Drawing.Graphics]::FromImage($p).CopyFromScreen(${left}, ${top}, 0, 0, $p.Size); $c = $p.GetPixel(0, 0); "$($c.R) $($c.G) $($c.B)"`;
    const said = await Bun.$`powershell -NoProfile -Command ${script}`.text();
    return said.trim().split(' ').map(Number);
  }
  if (platform === 'darwin') {
    const file = join(folder, 'dot.bmp');
    await Bun.$`screencapture -x -t bmp -R ${`${String(x)},${String(y)},4,4`} ${file}`.quiet();
    const bytes = new Uint8Array(await Bun.file(file).arrayBuffer());
    const from = new DataView(bytes.buffer).getUint32(10, true);
    const [blue = 0, green = 0, red = 0] = bytes.subarray(from);
    return [red, green, blue];
  }
  const said =
    await Bun.$`import -window root -crop ${`1x1+${String(left)}+${String(top)}`} -depth 8 rgb:-`.arrayBuffer();
  return [...new Uint8Array(said)];
}

/** What was not as it should be. */
export async function glassProblems(env: Record<string, string> = {}): Promise<unknown[]> {
  // Without it, a desktop of Linux cannot show one window through another
  await using mixes =
    platform === 'linux'
      ? Bun.spawn(['picom', '--backend', 'xrender', '--config', '/dev/null'], {
          stdio: ['ignore', 'ignore', 'ignore'],
        })
      : null;
  if (mixes !== null) await Bun.sleep(1000);
  await using made = await make(['transparent'], env);
  const file = join(made.folder, 'glass.txt');
  await Bun.write(file, 'first');
  made.open(file);
  await goThrough(file, [['press', () => hands.press('a')]]);
  const { dots, scale } = await found(file, isGlass);
  const seen = [
    await colour(dots.red, scale, made.folder),
    await colour(dots.clear, scale, made.folder),
  ] as const;
  console.error(dots, scale, seen);
  const more = await [
    [80, 331],
    [300, 400],
    [500, 440],
    [650, 540],
    [900, 700],
  ].reduce<Promise<unknown[]>>(
    async (all, dot) => [
      ...(await all),
      [dot, await colour(dot as unknown as Dot, scale, made.folder)],
    ],
    Promise.resolve([]),
  );
  console.error('PROBE glass', JSON.stringify(env), JSON.stringify(seen), JSON.stringify(more));
  // A screen has its own colours, so they are only about right
  const isOnly = (rgb: readonly number[], at: number): boolean =>
    rgb.every((part, index) => (index === at ? part > 140 : part < 110));
  const isRight = isOnly(seen[0], 0) && isOnly(seen[1], 1);
  if (!isRight) await picture('glass');
  await Bun.write(file, 'go');
  await found(file, (what): what is object => 'next' in what && what.next === 'end');
  return isRight ? [] : [{ glass: { dots, scale, seen } }];
}
