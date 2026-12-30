/**
 * Runs programs of the computer and a terminal from the page of an app that says so, and tries it from where nobody may: a frame, another
 * site, and an app that says less. Nothing goes on when the page has gone: `mise run test:window -- programs`.
 */
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { attack, IS_THERE } from './sample/programs';
import { ends, found, make } from './with/made';

const isWindows = process.platform === 'win32';
const BUN = process.execPath;
const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};
type Said = Record<string, unknown> & { next: string };
const isAt =
  (name: string) =>
  (what: object): what is Said =>
    'next' in what && what.next === name;
const fine = (output: string, more: object = {}): object => ({
  code: 0,
  output: `${output}\n`,
  errors: '',
  ...more,
});

async function open(allow: readonly string[], mode: string): Promise<Said> {
  const origin = isWindows ? 'http://app.localhost' : 'app://localhost';
  const at = { folder: '' };
  using server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: ({ headers, method }) => {
      console.error(
        `okeru-webview: the other site was asked: ${method} ${headers.get('user-agent') ?? ''}`,
      );
      return new Response(attack(origin, { bun: BUN, bad: join(at.folder, 'bad.txt') }), {
        headers: { 'content-type': 'text/html' },
      });
    },
  });
  const site = `http://127.0.0.1:${String(server.port)}`;
  await using made = await make(
    allow,
    process.platform === 'linux' ? { LANG: 'C.UTF-8' } : {},
    {},
    () =>
      mode === 'little'
        ? ['--may-run', `${BUN} --print *`, '--may-run', `${BUN} -e ${IS_THERE} <file>`]
        : [`--connect=${site}`],
  );
  const { folder } = made;
  at.folder = folder;
  const [file, heart, bad] = ['programs.txt', 'heart.txt', 'bad.txt'].map((name) =>
    join(folder, name),
  ) as [string, string, string];
  const told = { bun: BUN, heart, bad, mode, site: `${site}/` };
  await Bun.write(file, JSON.stringify(told));
  const app = made.open(file);
  const said = await found(file, isAt('end'));
  if (mode === 'little') return said;
  const beats = async (): Promise<number> => {
    const text = await Bun.file(heart)
      .text()
      .catch(() => '');
    return text.length;
  };
  if (mode === 'reload') await found(file, isAt('loaded'));
  else same('the app ends by itself', await ends(app), true);
  await Bun.sleep(1000);
  const before = await beats();
  await Bun.sleep(1000);
  same(`${mode}: the program of a program was there`, before > 0, true);
  same(`${mode}: and nothing of it goes on`, await beats(), before);
  const names = await readdir(folder);
  same(`${mode}: nobody else has run anything`, names.includes('bad.txt'), false);
  return said;
}

const [all, , little] = await Promise.all([
  open(['any-command'], 'all'),
  open(['any-command'], 'reload'),
  open([], 'little'),
]);
console.error(Bun.inspect({ all, little }, { depth: 9 }));
const newline = isWindows ? '\r\n' : '\n';
const refused = { own: false, parents: 'refused', plain: 'refused', guessed: 'refused' };
Object.entries({
  args: fine('a b|$HOME "%PATH%" \'& echo|牛乳'),
  failed: { code: 7, output: '', errors: 'なぜ\n' },
  env: fine('値'),
  shell: { code: 0, output: `牛乳${newline}b${newline}`, errors: '' },
  letters: { code: 0, output: '牛乳', errors: '' },
  missing: 'NotFoundError',
  aborted: 'TimeoutError',
  talk: ['2 牛乳', '1 b', 'ready', { code: 0 }],
  many: [26, 12],
  flood: { code: undefined },
  terminal: { code: 5 },
  sandbox: refused,
}).forEach(([name, wanted]) => same(name, all[name], wanted));
same('another site', Bun.deepEquals(all['other'], refused) || all['other'] === 'nothing', true);
Object.entries({
  written: fine('42'),
  option: 'NotAllowedError',
  another: 'NotAllowedError',
  shell: 'NotAllowedError',
  terminal: 'NotAllowedError',
  env: 'NotAllowedError',
  cwd: 'NotAllowedError',
  chosen: fine('true'),
  notChosen: 'NotAllowedError',
  inTerminal: 'NotAllowedError',
}).forEach(([name, wanted]) => same(`an app that says less: ${name}`, little[name], wanted));

if (problems.length > 0) {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
