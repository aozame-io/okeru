/**
 * Uses the menus of the window, the tray, a key that works while the window is hidden, and the entry at the login, as a person does:
 * `mise run test:menus`.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';

import { programIn } from '../src/index';
import { desktop } from './desktop';
import { appOnMac, closeWindow, windowOnLinux, windows } from './frame';
import { events, goThrough, hands, picture, type Step } from './hands';
import { ends, found, ID, make } from './made';

type Menus = {
  /** An entry of a menu of the window. */
  inWindow: (menu: string, label: string) => Promise<unknown>;
  /** An entry of the menu that the page opens where the mouse is, or where the key for it says. */
  inPage: (label: string, by: 'key' | 'mouse') => Promise<unknown>;
  inTray: (label: string) => Promise<unknown>;
  /** What the system has for the login. */
  entry: () => Promise<string>;
};
const { platform } = process;
const isEnd = (what: object): what is Record<string, unknown> => 'next' in what;
const linux = platform === 'linux' ? await desktop('tray.py') : undefined;
await using made = await make(
  ['load', 'login', 'shortcuts', 'tray'],
  linux === undefined ? {} : { DBUS_SESSION_BUS_ADDRESS: linux.address },
);
// Another app, that has a key before this one asks for it
const holding = await made.cli(
  'page',
  '--id',
  `${ID}.other`,
  '--out',
  'other',
  '--allow',
  'shortcuts',
);
const key = join(made.folder, 'key.txt');
await Bun.write(key, 'first');
const holder = made.openAt(programIn(holding), key);
console.error(await found(key, isEnd));

const file = join(made.folder, 'menus.txt');
await Bun.write(file, 'first');
const app = made.open(file);
const pid = String(app.pid);

const IN_MENU = ['By hand', 'All'];
/** The keys to get to an entry of a menu in which nothing is chosen yet. */
const downTo = <Down>(label: string, down: Down): Down[] =>
  Array.from({ length: IN_MENU.indexOf(label) + 1 }, () => down);
/** The middle of the window. */
async function middleOnLinux(): Promise<string[]> {
  const window = await windowOnLinux(pid);
  const place = await Bun.$`xdotool getwindowgeometry --shell ${window}`.text();
  const at = (name: string): number =>
    Number(new RegExp(`^${name}=(\\d+)$`, 'mu').exec(place)?.[1]);
  const middle = [at('X') + at('WIDTH') / 2, at('Y') + at('HEIGHT') / 2];
  return middle.map((dots) => String(Math.round(dots)));
}
const onLinux: Menus = {
  async inWindow(_, label) {
    const place = await Bun.$`xdotool getwindowgeometry --shell ${await windowOnLinux(pid)}`.text();
    const at = (name: string): number =>
      Number(new RegExp(`^${name}=(\\d+)$`, 'mu').exec(place)?.[1]);
    await Bun.$`xdotool mousemove ${at('X') + 25} ${at('Y') + 12} click 1`.quiet();
    await Bun.sleep(1000);
    // The first menu, and nothing is chosen in it yet
    await Bun.$`xdotool key ${downTo(label, 'Down')} Return`.quiet();
  },
  async inPage(label, by) {
    await Bun.$`xdotool mousemove ${await middleOnLinux()}`.quiet();
    await (by === 'key' ? Bun.$`xdotool key Menu` : Bun.$`xdotool click 3`).quiet();
    await Bun.sleep(1000);
    await Bun.$`xdotool key ${downTo(label, 'Down')} Return`.quiet();
  },
  inTray: (label) => Promise.resolve(linux?.tell(label)),
  entry: () => Bun.file(join(made.folder, 'config/autostart', `${ID}.desktop`)).text(),
};
const inApp = appOnMac(pid);
const onMac: Menus = {
  inWindow: (menu, label) =>
    events(
      `click menu item "${label}" of menu "${menu}" of menu bar item "${menu}" of menu bar 1 of ${inApp}`,
    ),
  async inPage(label) {
    const script = `tell application "System Events" to get (position of window 1 of ${inApp}) & (size of window 1 of ${inApp})`;
    const place = await Bun.$`osascript -e ${script}`.text();
    const [x = 0, y = 0, width = 0, height = 0] = place.split(',').map(Number);
    const at = [x + width / 2, y + height / 2].map(String);
    await picture(`before-${label}`);
    const clicked = await Bun.$`swift ${join(import.meta.dir, 'click.swift')} ${at}`
      .nothrow()
      .quiet();
    console.error(place, at, clicked.exitCode, clicked.stderr.toString());
    await Bun.sleep(1000);
    await picture(`clicked-${label}`);
    await downTo(label, 125).reduce(async (before, down) => {
      await before;
      await events(`key code ${String(down)}`);
    }, Promise.resolve());
    await picture(`down-${label}`);
    await events('key code 36');
    await Bun.sleep(1000);
    await picture(`chosen-${label}`);
  },
  async inTray(label) {
    const tray = `menu bar item 1 of menu bar 2 of ${inApp}`;
    // It says that it is done only when the menu is closed
    const opens = Promise.allSettled([events(`click ${tray}`)]);
    await Bun.sleep(1500);
    await events(`click menu item "${label}" of menu 1 of ${tray}`);
    await opens;
  },
  entry: () => Bun.file(join(homedir(), 'Library/LaunchAgents', `${ID}.plist`)).text(),
};
const onWindows: Menus = {
  inWindow: (menu, label) => windows(`InWindow(${pid}, '${menu}', '${label}')`),
  inPage: (label, by) => windows(`InPage(${pid}, '${label}', $${String(by === 'key')})`),
  inTray: (label) => windows(`InTray(${pid}, '${label}')`),
  entry: () =>
    Bun.$`powershell -NoProfile -Command ${`(Get-Item HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run).GetValue('${ID}')`}`.text(),
};
const person = { darwin: onMac, win32: onWindows }[platform as string] ?? onLinux;

const problems: unknown[] = [];
let entry = '';
const steps: readonly Step[] = [
  ['byHand', () => person.inWindow('Things', 'By hand')],
  ['bySystem', () => person.inWindow('Things', 'All')],
  ['inPage', () => person.inPage('By hand', 'mouse')],
  // A Mac has no key for it
  ['inPageByKey', () => person.inPage('By hand', platform === 'darwin' ? 'mouse' : 'key')],
  ['inPageBySystem', () => person.inPage('All', 'mouse')],
  ['byKey', () => hands.press('Control+j')],
  ['everywhere', hands.everywhere],
  ['inTray', () => person.inTray('Show')],
  [
    'login',
    async () => {
      entry = await person.entry();
      await hands.press('a');
    },
  ],
  [
    'onTray',
    async () => {
      await closeWindow(pid);
      await Bun.sleep(1500);
      await (platform === 'win32' ? windows(`OnTray(${pid})`) : person.inTray('Show'));
    },
  ],
  [
    'leave',
    async () => {
      // The window is still hidden, and comes back when the app is opened again
      if (platform !== 'darwin' && !(await ends(made.open())))
        problems.push('the second one goes on');
      if (platform === 'linux') await windowOnLinux(pid);
      if (platform === 'win32') console.error(await windows(`IsShown(${pid})`));
      await person.inTray('Leave');
    },
  ],
];
await goThrough(file, steps);
const hasEnded = await ends(app);
holder.kill();
const said = await found(file, isEnd);
console.error(said, entry);
const tray = await linux?.end();
if (tray !== undefined) console.error(tray);
// A Mac does not tell of all
const nobody = platform === 'darwin' ? 'unknown' : 'free';
const expected = {
  inWindow: true,
  bySystem: 'all of it',
  inPageBySystem: 'all of the page',
  // The page hears of it once the menu is closed
  isClosed: true,
  before: [nobody, 'taken', nobody, 'unusable'],
  refused: ['CmdOrCtrl+Shift+8', 'CmdOrCtrl+Nothing'],
  after: [nobody, 'taken', nobody, 'unusable'],
  ...(platform === 'darwin' ? { ofMac: ['taken', 'taken', 'unknown'] } : {}),
  atFirst: false,
  wanted: true,
  atLast: false,
  isWatched: true,
  restsWhileHidden: true,
  // The page of a window that is not to be seen knows it. The web view of Windows does not tell it
  ...(platform === 'win32' ? {} : { everywhere: 'hidden', onTray: 'hidden' }),
};
if (!Bun.deepEquals({ ...said, ...expected }, said)) problems.push({ said, expected });
if (!hasEnded) problems.push('it does not end when it is told to in the tray');
if (!entry.includes(made.program) || !entry.includes('--hidden')) problems.push({ entry });
if (problems.length > 0) await picture('menus');

{
  await using other = await make();
  const refused = join(other.folder, 'no-menus.txt');
  await Bun.write(refused, 'first');
  other.open(refused);
  const all = await found(refused, isEnd);
  console.error(all);
  const no = 'NotAllowedError';
  const right = { watch: no, tray: no, key: no, keys: no, login: no, hide: no, shown: 'visible' };
  if (!Bun.deepEquals({ ...all, ...right }, all)) problems.push({ all, right });
}
if (problems.length === 0) console.error('okeru-webview: the menus do what they should');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
