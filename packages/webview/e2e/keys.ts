/**
 * Uses the app with keys, as a person does: a new window, the windows of the system to open and to save a file, `confirm`, and
 * closing with something that is not saved. Those are not of the page, so only the system can press keys in them:
 * `mise run test:window -- keys`.
 */
import { join } from 'node:path';

import { events, goThrough, hands, hasTitle, picture, type Step } from './with/hands';
import { ends, make } from './with/made';
import { areRecent } from './with/recent';

await using made = await make();
const { folder, open } = made;
const said = join(folder, 'keys.txt');
const chosen = join(folder, 'chosen.txt');
const saved = join(folder, 'saved.txt');
await Promise.all([Bun.write(said, 'first'), Bun.write(chosen, 'mine')]);

const app = open(said);
/** What the menu of the Dock does, which has no keys. */
const asDock = (): Promise<unknown> => {
  const script = `ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationWithProcessIdentifier(${String(app.pid)}).terminate`;
  return Bun.$`osascript -l JavaScript -e ${script}`.quiet();
};
/** Three times, as when the key is held. Then the person wants to stay. */
async function quits(quit: () => Promise<unknown>): Promise<void> {
  await quit();
  await quit();
  await quit();
  await Bun.sleep(4000);
  await hands.press('Escape');
}

const steps: readonly Step[] = [
  ['another', () => hands.press('a')],
  [
    'open',
    async (isWaiting) => {
      await hasTitle('open');
      await hands.choose(chosen, isWaiting);
    },
  ],
  [
    'save',
    async (isWaiting) => {
      await hasTitle('save');
      await hands.choose(saved, isWaiting);
    },
  ],
  ['cancel', () => hands.press('Escape')],
  [
    'agree',
    async () => {
      await hasTitle('ask');
      await hands.press('Enter');
    },
  ],
  ['disagree', () => hands.press('Escape')],
  ['stay', () => hands.press('Escape')],
  ...(process.platform === 'darwin'
    ? ([
        ['quit', () => quits(() => events('keystroke "q" using command down'))],
        ['dock', () => quits(asDock)],
      ] as const)
    : []),
  ['leave', () => hands.press('Enter')],
];
await goThrough(said, steps);
const hasEnded = await ends(app);
const last: unknown = await Bun.file(said).json();
const isRecent = await areRecent(made, [chosen, saved]);
const expected = {
  another: 'open',
  open: 'chosen.txt: mine',
  save: 'saved.txt: saved',
  cancel: 'AbortError',
  agree: true,
  disagree: false,
  stay: 1,
  ...(process.platform === 'darwin' ? { quit: 1, dock: 1 } : {}),
  next: 'leave',
};
const text = await Bun.file(saved).text();
if (hasEnded && isRecent && text === 'saved' && Bun.deepEquals(last, expected))
  console.error('okeru-webview: the keys do what they should');
else {
  await picture('end');
  console.error({ hasEnded, isRecent, text, last, expected });
  process.exitCode = 1;
}
