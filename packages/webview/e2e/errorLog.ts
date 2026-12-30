/**
 * An app goes wrong in its real window, and what is written down is looked at: `mise run test:window -- errorLog`. What the page, a frame of another site
 * or the helper could say of the person must not be in it.
 */
import { mkdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { programIn } from '../src/index';
import type { open as Open } from '../src/test';
import { errorLogOf, type Noted } from './with/errorLogOf';
import { ends, make } from './with/made';

const LONGEST = 60_000;
await using made = await make();
const { folder } = made;
const helper = join(folder, 'build/works');
await Bun.build({
  entrypoints: [join(import.meta.dir, 'sample/helper/helper.ts')],
  compile: { outfile: helper },
});

/** Another site has an origin of its own, as this frame does. */
const FRAME = `<script>
  fetch('/~okeru/error', { method: 'POST', body: '"frame words"' }).catch(() => undefined);
  setTimeout(() => { throw new Error('frame words'); });
</script>`;
/** All that goes wrong. The last one says that the others are through. */
const BROKEN = `
const { okeruWindow } = globalThis;
addEventListener('unhandledrejection', (event) => {
  if (event.reason?.message === 'dealt with') event.preventDefault();
});
const isShown = await okeruWindow.showErrorLog();
const later = (task) => setTimeout(task);
function breaks() { throw new Error('it broke: ' + isShown, { cause: new TypeError('the cause') }); }
later(breaks);
later(breaks);
// Not as its last call: WebKit leaves the frame out then, and says only "Script error."
later(() => { JSON.parse('my secret words'); });
later(() => { throw { password: 'object words' }; });
void Promise.reject(new Error('a promise'));
void Promise.reject(new Error('dealt with'));
void Promise.reject('she said "quoted words" twice "again"');
later(() => reportError(new Error('told by the page itself')));
await okeruWindow.callHelper('panic').catch(() => undefined);
later(() => { throw new Error('the last one'); });
`;
const page = (script: string, body = ''): string =>
  `<!doctype html><title>App</title>${body}<script type="module" src="/main.js?v=1"></script><!-- ${script.length} -->`;
await Promise.all([
  Bun.write(
    join(folder, 'broken/index.html'),
    page(BROKEN, `<iframe sandbox="allow-scripts" srcdoc="${Bun.escapeHTML(FRAME)}"></iframe>`),
  ),
  Bun.write(join(folder, 'broken/main.js'), BROKEN),
  Bun.write(join(folder, 'closes/index.html'), page('close();')),
  Bun.write(join(folder, 'closes/main.js'), 'setTimeout(() => close(), 500);'),
  ...['broken', 'closes'].map((name) =>
    Bun.write(join(folder, name, 'manifest.webmanifest'), '{ "name": "Errors" }'),
  ),
]);
const id = 'io.example.errors';
const args = ['--id', id, '--app-version', '1.2.3'];
const broken = await made.cli('broken', ...args, '--out', 'one', '--helper', helper, '--error-log');
// The same app for what it stores, and another page
const closes = await made.cli('closes', ...args, '--out', 'two', '--error-log');
const without = await made.cli('broken', ...args, '--out', 'three', '--helper', helper);
const kept =
  process.platform === 'darwin'
    ? join(homedir(), 'Library/Application Support', id)
    : join(folder, 'data', id);

const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};
async function until(
  isIt: (all: Noted[]) => boolean,
  end = Date.now() + LONGEST,
): Promise<Noted[]> {
  const all = await errorLogOf(kept);
  if (isIt(all) || Date.now() > end) return all;
  await Bun.sleep(100);
  return until(isIt, end);
}

const app = made.openAt(programIn(broken));
await until(
  (all) =>
    all.some(({ text }) => text.includes('the last one')) &&
    all.some(({ title }) => title.includes('helper')),
);
await Bun.sleep(1000);
const all = await errorLogOf(kept);
const whole = all.map(({ title, text }) => `${title}\n${text}`).join('\n\n');
console.error(whole);
const count = (text: string): number => all.filter((one) => one.text.includes(text)).length;
same(
  'an error is there once, and nothing was to be shown before it',
  count('Error: it broke: false'),
  1,
);
same('so is what it came from', count('TypeError: the cause'), 1);
same('and where it was, without the address', /\/main\.js:\d+:\d+/u.test(whole), true);
same('no address of the app is in it', /app:\/\/|app\.localhost|\?v=/u.test(whole), false);
same('a promise is there', count('Error: a promise'), 1);
same('what the page tells itself is there', count('told by the page itself'), 1);
same('what the page has dealt with is not', count('dealt with'), 0);
same('of what is no error, only its kind is there', count('not an Error but Object'), 1);
same('a wrong JSON is there', count('SyntaxError'), 1);
same(
  'it says nothing of what was in them',
  ['secret words', 'object words', 'quoted words', 'frame words', 'helper words'].filter((words) =>
    whole.includes(words),
  ),
  [],
);
const ended = all.find(({ title }) => title === 'The helper crashed or failed');
same('the helper is there', /101[^]*panicked at src\/main\.rs:4:9$/u.test(ended?.text ?? ''), true);
same(
  'each has the version',
  all.filter(({ text }) => !text.includes('Errors 1.2.3, ')),
  [],
);

/** On Windows, the web view holds its files for a moment after the app is gone. */
async function clear(path: string, tries = 40): Promise<void> {
  try {
    await rm(path, { recursive: true, force: true });
  } catch (error) {
    if (tries === 1) throw error;
    await Bun.sleep(500);
    await clear(path, tries - 1);
  }
}

app.kill('SIGKILL');
await app.exited;
const CUT = 'Before this start, the app ended without being closed';
const cuts = async (): Promise<number> => {
  const now = await errorLogOf(kept);
  return now.filter(({ title }) => title === CUT).length;
};
same('it closes', await ends(made.openAt(programIn(closes))), true);
same('the next start tells that it was cut', await cuts(), 1);
same('it closes again', await ends(made.openAt(programIn(closes))), true);
same('one that was closed was not cut', await cuts(), 1);

{
  const { open } = (await import(join(folder, 'node_modules/@okeru/webview/dist/test.js'))) as {
    open: typeof Open;
  };
  const data = join(folder, 'other');
  // A Mac takes no other folder: there it is the one that the apps before had.
  await clear(kept);
  const itsKept = process.platform === 'darwin' ? kept : data;
  await mkdir(itsKept, { recursive: true });
  await using opened = await open({
    app: without,
    env: { XDG_DATA_HOME: data, LOCALAPPDATA: data },
  });
  const its = await opened.window();
  const said = await its.evaluate(async () => {
    const { okeruWindow } = globalThis as unknown as {
      okeruWindow: { showErrorLog: () => Promise<boolean> };
    };
    try {
      return String(await okeruWindow.showErrorLog());
    } catch (error) {
      return error instanceof Error ? error.name : 'nothing';
    }
  });
  same('an app that does not want it has none', said, 'NotAllowedError');
  const files = await Array.fromAsync(new Bun.Glob('**/{errors.log,running}').scan(itsKept));
  same('and no file', files, []);
}
await clear(kept);
if (problems.length > 0) {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
