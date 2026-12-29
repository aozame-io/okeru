/** What the system shows on the icon of an app, after its pages have asked for it (sample/badge.ts). */
import { join } from 'node:path';

import { desktop } from './desktop';
import { goThrough, hands, picture, type Step } from './hands';
import { found, ID, make } from './made';

const { platform } = process;
const isEnd = (what: object): what is object => 'next' in what && what.next === 'end';

/** What the Dock says of the app to those who cannot see it. */
async function label(): Promise<string> {
  const asks = `tell application "System Events" to tell process "Dock" to get value of attribute "AXStatusLabel" of UI element "Sample" of list 1`;
  const said = await Bun.$`osascript -e ${asks}`.nothrow().quiet();
  console.error(said.stdout.toString(), said.stderr.toString());
  return said.stdout.toString().trim();
}
/** How many dots of the screen have the red of the mark, which the page has drawn (`src/page/badge.ts`), and how many the green of a bar. */
async function dots(): Promise<{ red: number; green: number }> {
  const script = `
    Add-Type -Path '${join(import.meta.dir, 'taskbar.cs')}' -ReferencedAssemblies System.Windows.Forms, System.Drawing
    [Taskbar]::Dots()`;
  const said = await Bun.$`powershell -NoProfile -Command ${script}`.text();
  console.error(said.trim());
  const [red = 0, green = 0] = said.trim().split(' ').map(Number);
  return { red, green };
}
const looks: Record<string, (name: string) => Promise<unknown>> = {
  async darwin(name) {
    const said = await label();
    const expected = { number: '5', dot: '•' }[name] ?? '';
    return (said === 'missing value' ? '' : said) === expected ? null : { [name]: said };
  },
  async win32(name) {
    const said = await dots();
    const isMarked = name === 'number' || name === 'dot';
    return said.red > 10 === isMarked ? null : { [name]: said };
  },
};

/** What was not as it should be. */
export async function badgeProblems(): Promise<unknown[]> {
  const dock = platform === 'linux' ? await desktop('dock.py') : undefined;
  await using made = await make(
    ['badge'],
    dock === undefined ? {} : { DBUS_SESSION_BUS_ADDRESS: dock.address },
  );
  const file = join(made.folder, 'badge.txt');
  await Bun.write(file, 'first');
  made.open(file);
  const problems: unknown[] = [];
  const look =
    (name: string): Step[1] =>
    async () => {
      if (name === 'press') await hands.press('a');
      problems.push(await looks[platform]?.(name));
      await Bun.write(file, 'go');
    };
  const steps = ['number', 'dot', 'progress', 'press', 'other', 'closed', 'none'];
  await goThrough(
    file,
    steps.map((name) => [name, look(name)]),
  );
  await found(file, isEnd);
  if (dock !== undefined) {
    const written = await dock.end();
    const heard = written.trim().split('\n');
    const says = heard.map((line) => JSON.parse(line) as [string, Record<string, unknown>]);
    const wrong = says.find(([app]) => app !== `application://${ID}.desktop`);
    const said = says.map(([, now]) => [
      now['count-visible'] === true ? now['count'] : null,
      now['progress-visible'] === true ? now['progress'] : null,
    ]);
    const expected = [
      [5, null],
      [1, null],
      [null, null],
      [null, 0.4],
      [null, 0.75],
      [null, 0.4],
      [null, null],
    ];
    if (wrong !== undefined || !Bun.deepEquals(said, expected)) problems.push({ wrong, said });
  }
  const all = problems.filter((problem) => problem !== null && problem !== undefined);
  if (all.length > 0) await picture('badge');
  return all;
}
