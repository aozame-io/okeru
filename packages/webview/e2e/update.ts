/**
 * Installs an old version of an app, lets it find a newer one on a server, and looks whether it becomes that one, on the system that this
 * runs on: `mise run test:window -- update`. It changes the computer that it runs on, so it is for the CI. The server is a real one with https, and
 * its certificate is one that this computer is told to trust for as long as the test takes.
 */
import { generateKeyPairSync } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { removed } from '../src/test/copy';
import { publicPartOf } from '../src/update/key';
import { ends, make } from './with/made';
import {
  asksForPassword,
  end as endApp,
  ID,
  install,
  installed,
  NAME,
  program,
  uninstall,
} from './with/updating/computer';
import { end as endServer, from, got, publish, site, told } from './with/updating/server';

const { platform } = process;
const problems: string[] = [];
const check = (what: string, isRight: boolean): void => {
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push(what);
};
/** What the app says of itself, twice a second. */
type Said = {
  is: string;
  ready: boolean;
  version?: string;
  until?: number;
  left: string | null;
  warned: string[];
};

await using made = await make();
const { folder } = made;
const kept =
  platform === 'darwin'
    ? join(homedir(), 'Library/Application Support', ID)
    : join(folder, 'data', ID);
/** Another one is opened by the app itself then, and is not a child of this test. */
const open = (): Bun.Subprocess => made.openAt(program);

const heard: Said[] = [];
let wish = '';
const headers = { 'access-control-allow-origin': '*' };
const listener = Bun.serve({
  port: 0,
  async fetch(request) {
    heard.push((await request.json()) as Said);
    const answer = wish;
    wish = '';
    return new Response(answer, { headers });
  },
});
/** Once it says what `isIt` wants. */
async function until(what: string, isIt: (said: Said) => boolean, long = 90_000): Promise<Said> {
  const end = Date.now() + long;
  heard.length = 0;
  // oxlint-disable-next-line no-restricted-syntax -- アプリがいつ言うか分からないので、言うまで待つ
  while (Date.now() < end) {
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await Bun.sleep(100);
    const last = heard.at(-1);
    if (last !== undefined && isIt(last)) {
      check(what, true);
      return last;
    }
  }
  throw new Error(
    `${what}: not after ${String(long)} ms. ${Bun.inspect({ last: heard.at(-1), got })}`,
  );
}
/** Whether it says nothing any more. */
async function isSilent(): Promise<boolean> {
  await Bun.sleep(1500);
  heard.length = 0;
  await Bun.sleep(2500);
  return heard.length === 0;
}

const pair = generateKeyPairSync('ed25519').privateKey;
const other = generateKeyPairSync('ed25519').privateKey;
const pemOf = (one: typeof pair): string => one.export({ type: 'pkcs8', format: 'pem' });
/** Makes this version and its installer. `by`: the key that the app of it takes. */
async function release(version: string, by = pair): Promise<string> {
  const page = join(folder, `page-${version}`);
  const built = await Bun.build({
    entrypoints: [join(import.meta.dir, 'sample/updates/index.html')],
    outdir: page,
    define: {
      SERVER: JSON.stringify(`http://localhost:${String(listener.port)}/`),
      VERSION: JSON.stringify(version),
    },
  });
  if (!built.success) throw new Error('the page was not built');
  await Bun.write(join(page, 'manifest.webmanifest'), JSON.stringify({ name: NAME }));
  const out = `out-${version}`;
  const source = [
    '--update',
    from,
    '--public-key',
    publicPartOf(by),
    '--connect',
    `http://localhost:${String(listener.port)}`,
  ];
  await made.cli(`page-${version}`, '--id', ID, '--out', out, '--app-version', version, ...source);
  process.env['OKERU_UPDATE_KEY'] = pemOf(by);
  const installer = await made.cli('installer', out, '--out', `release-${version}`);
  delete process.env['OKERU_UPDATE_KEY'];
  return installer;
}
const releaseOf = (version: string): string => join(folder, `release-${version}`);

try {
  const first = await release('1.0.0');
  await release('1.1.0');
  await release('1.2.0');
  // The same version, signed with a key of somebody else
  await Bun.$`mv ${releaseOf('1.1.0')} ${releaseOf('1.1.0-good')}`;
  await release('1.1.0', other);
  await Bun.$`mv ${releaseOf('1.1.0')} ${releaseOf('1.1.0-other')}`;
  await install(join(folder, 'out-1.0.0'), first);

  await publish(releaseOf('1.0.0'));
  let app = open();
  await until('the version that is there is no newer one', ({ is }) => is === '1.0.0');
  await Bun.sleep(3000);
  check(`it has only asked: ${got.join(' ')}`, got.length === 1 && heard.at(-1)?.ready === false);
  wish = 'update';
  await Bun.sleep(2000);
  check('without a newer one, nothing happens', heard.at(-1)?.is === '1.0.0');
  wish = 'close';
  check('it ends', await ends(app));

  await publish(releaseOf('1.1.0-other'));
  app = open();
  const refused = await until('one that somebody else signed is refused', ({ warned }) =>
    warned.some((what) => what.includes('not signed with the key')),
  );
  check('it is not ready then', !refused.ready);
  wish = 'close';
  await ends(app);

  await publish(releaseOf('1.1.0-good'));
  // The right words about another file
  const told110 = await Bun.file(await told()).text();
  const payload = /\\"file\\":\\"([^\\]+)\\"/u.exec(told110)?.[1] ?? '';
  const good = await Bun.file(join(site, payload)).bytes();
  await Bun.write(
    join(site, payload),
    good.with(good.length >> 1, (good[good.length >> 1] ?? 0) ^ 1),
  );
  app = open();
  await until('a file that was changed on the way is refused', ({ warned }) =>
    warned.some((what) => what.includes('not signed with the key')),
  );
  wish = 'close';
  await ends(app);

  await publish(releaseOf('1.1.0-good'));
  app = open();
  await until('a newer version is ready', ({ ready, version }) => ready && version === '1.1.0');
  check('until then the app is the old one', (await installed()) === '1.0.0');
  wish = 'update';
  check('the old one ends', await ends(app));
  const newer = await until(
    'the app has opened again as the newer one',
    ({ is }) => is === '1.1.0',
  );
  // Four times it was closed, and each time it kept something only then
  check(`it has what the old one kept: ${String(newer.left)}`, newer.left === '1.0.0 4');
  check('it is the one that is installed', (await installed()) === '1.1.0');
  await Bun.sleep(3000);
  check(
    'nothing newer is left',
    !(await Bun.file(join(kept, 'okeru-update/update.json')).exists()),
  );

  // This version has `within: 1`
  await publish(releaseOf('1.2.0'));
  wish = 'close';
  check('it ends too', await isSilent());
  app = open();
  const timed = await until('one more is ready', ({ ready }) => ready);
  const minutes = ((timed.until ?? 0) - Date.now()) / 60_000;
  check(`it says until when: ${minutes.toFixed(1)} minutes`, minutes > 0.8 && minutes <= 1);
  await until('the time is up, and nobody has done anything', ({ is }) => is === '1.2.0');
  check('that one is installed', (await installed()) === '1.2.0');
  wish = 'close';
  check('and it ends', await isSilent());

  // Whoever has the server, but not the key, cannot bring an old version back
  await publish(releaseOf('1.1.0-good'));
  got.length = 0;
  open();
  await until('the newest one asks', ({ is }) => is === '1.2.0');
  await Bun.sleep(3000);
  check(
    `an old version is not taken: ${got.join(' ')}`,
    got.length === 1 && heard.at(-1)?.ready === false,
  );
  wish = 'close';
  await isSilent();

  // Closed, and not updated: the next time, it is the newer one all the same. A package for Debian would ask for the password
  await uninstall();
  await install(join(folder, 'out-1.0.0'), first);
  app = open();
  await until('the old one finds it again', ({ ready }) => ready);
  wish = 'close';
  await ends(app);
  await Bun.sleep(platform === 'win32' ? 15_000 : 8000);
  const now = await installed();
  check(`closed, it is ${now}`, now === (asksForPassword ? '1.0.0' : '1.1.0'));
  check('and it stays closed', await isSilent());
} catch (error) {
  console.error(error);
  problems.push(String(error));
} finally {
  await endApp();
  await removed(kept);
  await endServer();
  await listener.stop(true);
}
if (problems.length > 0) {
  console.error(problems);
  process.exitCode = 1;
} else console.error('okeru-webview: the app becomes the newer one');
