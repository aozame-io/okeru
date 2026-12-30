/**
 * Puts secrets into the place that the system has for them, and takes them out after the app was opened again: `mise run test:window -- secrets`.
 * Then an app that does not say that it uses them, and on Linux a desktop that has no such place.
 */
import { join } from 'node:path';

import { busAlone } from './with/desktop';
import { found, ID, make } from './with/made';

const { platform } = process;
const problems: unknown[] = [];
type Said = Record<string, unknown> & { next: 'end' };
const isEnd = (what: object): what is Said => 'next' in what && what.next === 'end';
type Made = Awaited<ReturnType<typeof make>>;
async function check(made: Made, name: string, expected: Record<string, unknown>): Promise<void> {
  const file = join(made.folder, name);
  await Bun.write(file, 'first');
  const app = made.open(file);
  const said = await found(file, isEnd);
  console.error(name, said);
  if (!Bun.deepEquals(said, { ...expected, next: 'end' })) problems.push({ name, said, expected });
  app.kill();
  await app.exited;
}

/** The keyring of GNOME, open and empty. */
async function keyring(made: Made, address: string): Promise<Bun.Subprocess> {
  const env = {
    ...process.env,
    DBUS_SESSION_BUS_ADDRESS: address,
    XDG_DATA_HOME: join(made.folder, 'keyring'),
    XDG_RUNTIME_DIR: made.folder,
  };
  const daemon = Bun.spawn(
    ['gnome-keyring-daemon', '--foreground', '--unlock', '--components=secrets'],
    { env, stdio: [new Blob(['password']), 'ignore', 'ignore'] },
  );
  await Bun.$`gdbus wait --session --timeout 20 org.freedesktop.secrets`.env(env).quiet();
  return daemon;
}

const config = `--config-file=${join(import.meta.dir, 'with/bus.conf')}`;
const bus = platform === 'linux' ? await busAlone(config) : undefined;
const way = bus === undefined ? {} : { DBUS_SESSION_BUS_ADDRESS: bus.address };
{
  await using made = await make(['identity', 'secrets'], way);
  const refused = { atFirst: 'NotSupportedError', put: 'NotSupportedError' };
  if (bus !== undefined)
    await check(made, 'no-secrets.txt', {
      ...refused,
      replaced: 'NotSupportedError',
      got: 'NotSupportedError',
    });
  const daemon = bus === undefined ? undefined : await keyring(made, bus.address);
  await check(made, 'secrets.txt', {
    atFirst: null,
    got: '秘密 🔑',
    longest: true,
    empty: '',
    tooLong: 'TypeError',
    locked: platform === 'darwin' ? 'put away' : 'NotSupportedError',
    tooLongToLock: 'TypeError',
    noName: 'TypeError',
  });
  // Any program that reads the same place finds it there, by the id of the app
  const outside: Record<string, readonly string[]> = {
    darwin: ['security', 'find-generic-password', '-s', ID, '-a', 'token'],
    win32: ['cmdkey', `/list:${ID}/token`],
    linux: ['gdbus', 'introspect', '--session', '-d', 'org.freedesktop.secrets', '-r', '-p', '-o'],
  };
  const command = [
    ...(outside[platform] ?? []),
    ...(platform === 'linux' ? ['/org/freedesktop/secrets/collection'] : []),
  ];
  const listed = await Bun.$`${command}`.env({ ...process.env, ...way }).text();
  if (!listed.includes(ID)) problems.push({ listed });
  await check(made, 'secrets-again.txt', { atFirst: '秘密 🔑', gone: null });
  daemon?.kill();
  await daemon?.exited;
}
{
  await using made = await make([], way);
  const no = 'NotAllowedError';
  await check(made, 'no-secrets.txt', { atFirst: no, put: no, replaced: no, got: no });
}
bus?.end();
if (problems.length === 0) console.error('okeru-webview: the secrets are kept, and nowhere else');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
