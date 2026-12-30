/** Looks for words in the page with the keys, as in a browser: `mise run test:window -- find`. */
import { join } from 'node:path';

import { goThrough, hands, picture, type Step } from './with/hands';
import { ends, make } from './with/made';

/** `name`: of the picture that is taken while the words are found. */
const looksFor = async (name: string): Promise<void> => {
  await hands.press('Control+f');
  await Bun.sleep(1500);
  await hands.type('needle');
  await Bun.sleep(1500);
  await hands.press('Enter');
  await Bun.sleep(1000);
  await picture(name);
  await hands.press('Escape');
  await Bun.sleep(1000);
  await hands.press('a');
};
const asks = async (): Promise<void> => {
  await hands.press('Control+f');
  await Bun.sleep(1500);
  await hands.press('a');
};
const found = { keys: 'a', selected: 'needle', at: 'second' };
const none = { keys: 'a', selected: '', at: '' };

/** `expected`: what the page (sample/find.ts) says in the end. */
async function uses(
  name: string,
  steps: readonly Step[],
  expected: Readonly<Record<string, unknown>>,
  manifest: Readonly<Record<string, unknown>> = {},
): Promise<void> {
  await using made = await make([], {}, manifest);
  const said = join(made.folder, name);
  await Bun.write(said, 'first');
  const app = made.open(said);
  await goThrough(said, steps);
  const hasEnded = await ends(app);
  const last: unknown = await Bun.file(said).json();
  if (hasEnded && Bun.deepEquals(last, { ...expected, next: 'end' })) return;
  await picture('end');
  throw new Error(Bun.inspect({ name, hasEnded, last, expected }, { depth: 9 }));
}

await uses(
  'find.txt',
  [
    ['find', () => looksFor('found')],
    ['own', asks],
    ['menus', () => looksFor('found-with-menus')],
    ['line', asks],
  ],
  { find: found, asked: true, own: none, menus: found, chosen: true, line: none },
);
// With a title bar that the page paints, the bar is below the page, and on Linux the page looks for the keys of the menu
await uses(
  'find-below.txt',
  [
    ['find', () => looksFor('found-below')],
    ['line', asks],
  ],
  { find: found, chosen: true, line: none },
  { display_override: ['window-controls-overlay'] },
);
console.error('okeru-webview: words in the page are found');
