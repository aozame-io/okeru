/** Looks for words in the page with the keys, as in a browser: `mise run test:find`. */
import { join } from 'node:path';

import { goThrough, hands, picture, type Step } from './hands';
import { ends, make } from './made';

await using made = await make();
const said = join(made.folder, 'find.txt');
await Bun.write(said, 'first');
const app = made.open(said);

/** `name`: of the picture that is taken while the words are found. */
const say = async (when: string, what = 'Say'): Promise<void> => {
  if (process.platform !== 'win32') return;
  const text =
    await Bun.$`powershell -NoProfile -Command ${`Add-Type -Path '${join(import.meta.dir, 'focus.cs')}'; [Focus]::${what}()`}`.text();
  console.error(when, text);
};
const looksFor = async (name: string): Promise<void> => {
  await say('before');
  await hands.press('Control+f');
  await Bun.sleep(1500);
  await say('open');
  await hands.type('needle');
  await Bun.sleep(1500);
  await hands.press('Enter');
  await Bun.sleep(1000);
  await picture(name);
  await hands.press('Escape');
  await Bun.sleep(1000);
  await say('closed');
  await hands.press('n');
  await Bun.sleep(1000);
  await say('give', 'Give');
  await say('given');
  await hands.press('a');
};
const asks = async (): Promise<void> => {
  await hands.press('Control+f');
  await Bun.sleep(1500);
  await hands.press('a');
};
const steps: readonly Step[] = [
  ['find', () => looksFor('found')],
  ['own', asks],
  ['menus', () => looksFor('found-with-menus')],
  ['line', asks],
];
await goThrough(said, steps);
const hasEnded = await ends(app);
const last = (await Bun.file(said).json()) as Record<string, object>;
console.error(last);
const found = { keys: 'a', selected: 'needle' };
const none = { keys: 'a', selected: '', at: '' };
const isRight =
  Bun.deepEquals({ ...last['find'], ...found }, last['find']) &&
  Bun.deepEquals({ ...last['menus'], ...found }, last['menus']) &&
  Bun.deepEquals({ ...last, asked: true, own: none, chosen: true, line: none }, last);
if (hasEnded && isRight) console.error('okeru-webview: words in the page are found');
else {
  await picture('end');
  console.error({ hasEnded, isRight });
  process.exitCode = 1;
}
