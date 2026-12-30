/**
 * Asks from the page of an app for the battery, for how long nobody has touched the computer, for its screens, and to be told when it goes to
 * sleep: `mise run test:window -- power`. No computer of a test can go to sleep. On Linux a small program says so in the place of systemd.
 */
import { join } from 'node:path';

import type { Found } from './sample/power';
import { desktop } from './with/desktop';
import { found, make } from './with/made';

const isLinux = process.platform === 'linux';
const problems: unknown[] = [];
const check = (what: string, isRight: boolean, said: unknown): void => {
  if (!isRight) problems.push({ what, said });
};
/** Opens the app, and gives what it wrote once `isIt` holds. */
async function go(
  allow: readonly string[],
  isIt: (said: Found) => boolean,
  way: Readonly<Record<string, string>> = {},
  meanwhile: (path: string) => Promise<void> = () => Promise.resolve(),
): Promise<Found> {
  await using made = await make(allow, way);
  const file = join(made.folder, 'power.txt');
  await Bun.write(file, 'first');
  made.open(file);
  await meanwhile(file);
  const said = await found(
    file,
    (what): what is Found => 'slept' in what && isIt(what as unknown as Found),
  );
  console.error(JSON.stringify(said));
  return said;
}
const all = ['power', 'idle'];
const { address, tell, end } = await (isLinux
  ? desktop('power.py')
  : { address: '', tell: () => undefined, end: () => Promise.resolve('') });
const isAsked = (said: Found): boolean => said.idle.length > 0;
const sleeps = async (file: string): Promise<void> => {
  if (!isLinux) return;
  await found(file, (what): what is Found => isAsked(what as unknown as Found));
  tell('sleep');
  tell('wake');
};
/** The mouse is moved once the app has seen that nobody touches it. */
const touches = async (file: string): Promise<void> => {
  await sleeps(file);
  if (!isLinux) return;
  await found(file, (what): what is Found =>
    (what as unknown as Found).idle.some((n) => (n ?? 0) > 2),
  );
  await Bun.$`xdotool mousemove_relative 30 30`;
};
const isDone = ({ idle, slept }: Found): boolean =>
  isLinux
    ? slept.length > 1 && idle.some((now, at) => (now ?? 0) + 1 < (idle[at - 1] ?? 0))
    : idle.length > 3;
const said = await go(all, isDone, { DBUS_SYSTEM_BUS_ADDRESS: address }, touches);
await end();

const { power, told, idle, screens, web, slept, failed } = said;
check('nothing fails', failed.length === 0, failed);
const isPart =
  power !== undefined &&
  (power.battery === undefined || (power.battery >= 0 && power.battery <= 1));
check('the battery is a part', isPart, power);
check('it is told at once, and not again without a change', told.length === 1, told);
check(
  'nobody touches it',
  idle.every((now) => now !== undefined && now >= 0),
  idle,
);
check('sleep is told', slept.join(' ') === (isLinux ? 'sleep wake' : ''), slept);
const current = screens.filter(({ isCurrent }) => isCurrent);
check('there is one main screen', screens.filter((one) => one.isPrimary).length === 1, screens);
check(
  'the web counts the same',
  current.length === 1 &&
    current.every(({ width, height }) => width === web.width && height === web.height),
  { screens, web },
);

const refused = await go([], ({ failed: names }) => names.length > 3);
check(
  'it is refused',
  refused.failed.every((name) => name === 'NotAllowedError'),
  refused,
);
check('the screens are for all', refused.screens.length > 0, refused);
if (isLinux) {
  const gnome = await desktop('power.py', 'idle');
  const long = await go(all, isAsked, { DBUS_SESSION_BUS_ADDRESS: gnome.address });
  check('GNOME is asked first', long.idle[0] === 90.5, long);
  await gnome.end();
}

if (problems.length === 0) console.error('okeru-webview: the app knows of the computer');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
