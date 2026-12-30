/**
 * Opens an app again while it is open: with a link, with nothing and with a file. By default each gets a window of its own, and with
 * `focus-existing` in the manifest all of them come to the window that is there: `mise run test:window -- launch`.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { browser } from './with/browser';
import { goThrough, type Step } from './with/hands';
import { ends, found, make, type Made } from './with/made';
import { areRecent } from './with/recent';

const isMac = process.platform === 'darwin';
/**
 * What somebody could write into a link to get at more. None of it may be more than text. A Mac opens only what is an address already:
 * `open` would write all else anew, with `%2522` for `%22`.
 */
const LINK = `okerusample://item/3?a=1&b=%22${isMac ? '%E3%83%A1' : '"メモ'}`;
const AFTER = 'okerusample:after';
const inAddress = (link: string): string => `/index.html?link=${encodeURIComponent(link)}`;
const problems: unknown[] = [];
const isEnd = (what: object): what is Record<string, unknown> =>
  'next' in what && what.next === 'end';

/** As the system does it: a Mac has the app that runs do it, and on the others another one hands it over and ends. */
async function again({ app, open }: Made, ...words: string[]): Promise<void> {
  if (isMac) {
    await Bun.$`open -a ${app} ${words.filter((word) => word !== '--link')}`;
    return;
  }
  if (!(await ends(open(...words)))) problems.push({ goesOn: words });
}
async function run(made: Made, name: string, steps: readonly Step[]): Promise<Bun.Subprocess> {
  const file = join(made.folder, name);
  await Bun.write(file, 'first');
  const app = made.open(file);
  await goThrough(file, steps, 0);
  return app;
}

async function inOneWindow(): Promise<void> {
  await using made = await make([], {}, { launch_handler: { client_mode: 'focus-existing' } });
  const files = ['again.okerusample', 'other.txt'].map((name) => join(made.folder, name));
  await Promise.all(files.map((path) => Bun.write(path, 'first')));
  const app = await run(made, 'launches.txt', [
    // Windows makes several words of it, and only the first one may count
    ['link', () => again(made, '--link', LINK, ...(isMac ? [] : files))],
    [
      'plain',
      async () => {
        await again(made);
        // There it is a click in the Dock: the window comes to the front, and the page stays where it was. What it gets is what comes next
        if (isMac) await again(made, '--link', AFTER);
      },
    ],
    ['files', () => again(made, ...files)],
  ]);
  const said = await found(files[0] ?? '', isEnd);
  const expected = {
    link: [inAddress(LINK)],
    plain: [isMac ? inAddress(AFTER) : '/'],
    files: ['/', 'again.okerusample', 'other.txt'],
    // It never left the page that it had
    address: '/',
    next: 'end',
  };
  if (!Bun.deepEquals(said, expected)) problems.push({ said, expected });
  if (!(await ends(app))) problems.push('the app with one window did not end');
  // The others came right before the end, and the system may not have got to them
  if (!(await areRecent(made, [join(made.folder, 'launches.txt')])))
    problems.push('the system does not have the file as recent');
}
async function inAnother(): Promise<void> {
  await using made = await make();
  const app = await run(made, 'link.txt', [
    [
      'link',
      async () => {
        // As another app does it, or another window
        await Bun.write(join(made.folder, 'link.txt'), '{}');
        await again(made, '--link', LINK);
      },
    ],
  ]);
  const said = await found(join(made.folder, 'link.txt'), isEnd);
  const expected = { link: LINK, asked: 1, failed: 'AbortError', next: 'end' };
  if (!Bun.deepEquals(said, expected)) problems.push({ said, expected });
  if (!(await ends(app))) problems.push('the app with two windows did not end');
}

async function signingIn(): Promise<void> {
  await using made = await make();
  const { visited, ...env } = await browser(made);
  Object.assign(made.env, env);
  const link = 'okerusample://signed-in?code=a%20b';
  const file = join(made.folder, 'signs-in.txt');
  await Bun.write(file, 'first');
  const app = made.open(file);
  await goThrough(file, [['link', () => again(made, '--link', link)]], 0);
  const said = await found(file, isEnd);
  const expected = { refused: 'TypeError', closed: 'closed', link, next: 'end' };
  if (!Bun.deepEquals(said, expected)) problems.push({ said, expected });
  // Another window would keep it from ending
  if (!(await ends(app))) problems.push('the app that signs in did not end');
  const service = 'https://sign-in.invalid/authorize?a=1&b=2';
  const all = await visited();
  if (process.platform === 'linux' && !Bun.deepEquals(all, [service, service])) problems.push(all);
}

/** Another command has the name already, and keeps it. */
async function withoutCommand(): Promise<void> {
  const others = await mkdtemp(join(tmpdir(), 'okeru-others-'));
  await Promise.all(
    ['notes', 'notes.cmd'].map((file) => Bun.write(join(others, file), 'echo other')),
  );
  // Windows calls it `Path`
  const name = Object.keys(process.env).find((one) => one.toUpperCase() === 'PATH') ?? 'PATH';
  const path = `${others}${delimiter}${process.env[name] ?? ''}`;
  await using made = await make([], { [name]: path });
  const file = join(made.folder, 'command.txt');
  await Bun.write(file, 'first');
  made.open(file);
  const said = await found(file, (what): what is { said: unknown[] } => 'next' in what);
  const refused = 'InvalidModificationError';
  if (!Bun.deepEquals(said.said, [false, refused, false, refused])) problems.push(said);
  await rm(others, { recursive: true });
}

// A Mac has one place for what the app stores, so not at once
await inOneWindow();
await inAnother();
await signingIn();
await withoutCommand();
if (problems.length === 0) console.error('okeru-webview: what is opened goes where it should');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
