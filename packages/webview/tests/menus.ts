/**
 * Uses the menus of the window, the tray, a key that works while the window is hidden, and the entry at the login, as a person does:
 * `mise run test:menus`.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';

import { programIn } from '../src/index';
import { desktop } from './desktop';
import { events, goThrough, hands, picture, type Step } from './hands';
import { ends, found, ID, make } from './made';

type Menus = {
  /** An entry of a menu of the window. */
  inWindow: (menu: string, label: string) => Promise<unknown>;
  /** The key that works in every app. */
  everywhere: () => Promise<unknown>;
  inTray: (label: string) => Promise<unknown>;
  /** Closes the window with its button. */
  close: () => Promise<unknown>;
  /** What the system has for the login. */
  entry: () => Promise<string>;
};
const { platform } = process;
const isEnd = (what: object): what is Record<string, unknown> => 'next' in what;
const linux = platform === 'linux' ? await desktop('tray.py') : undefined;
await using made = await make(
  ['login', 'shortcuts', 'tray'],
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

const python = process.env['PYTHON'] ?? '/usr/bin/python3';
/** The window, once it is there to be seen. */
const windowOnLinux = async (): Promise<string> => {
  const said = await Bun.$`xdotool search --sync --onlyvisible --pid ${pid}`.text();
  return said.trim().split('\n').at(-1) ?? '';
};
const IN_MENU = ['By hand', 'All'];
const onLinux: Menus = {
  async inWindow(_, label) {
    const place = await Bun.$`xdotool getwindowgeometry --shell ${await windowOnLinux()}`.text();
    const at = (name: string): number =>
      Number(new RegExp(`^${name}=(\\d+)$`, 'mu').exec(place)?.[1]);
    await Bun.$`xdotool mousemove ${at('X') + 25} ${at('Y') + 12} click 1`.quiet();
    await Bun.sleep(1000);
    // The first menu, and nothing is chosen in it yet
    const down = Array.from({ length: IN_MENU.indexOf(label) + 1 }, () => 'Down');
    await Bun.$`xdotool key ${down} Return`.quiet();
  },
  everywhere: () => Bun.$`xdotool key ctrl+shift+9`.quiet(),
  inTray: (label) => Promise.resolve(linux?.tell(label)),
  close: async () =>
    Bun.$`${python} ${join(import.meta.dir, 'close.py')} ${await windowOnLinux()}`.quiet(),
  entry: () => Bun.file(join(made.folder, 'config/autostart', `${ID}.desktop`)).text(),
};
const inApp = `(first process whose unix id is ${pid})`;
const onMac: Menus = {
  inWindow: (menu, label) =>
    events(
      `click menu item "${label}" of menu "${menu}" of menu bar item "${menu}" of menu bar 1 of ${inApp}`,
    ),
  everywhere: () => events('key code 25 using {command down, shift down}'),
  async inTray(label) {
    const tray = `menu bar item 1 of menu bar 2 of ${inApp}`;
    // It says that it is done only when the menu is closed
    const opens = Promise.allSettled([events(`click ${tray}`)]);
    await Bun.sleep(1500);
    await events(`click menu item "${label}" of menu 1 of ${tray}`);
    await opens;
  },
  close: () =>
    events(`click (first button of window 1 of ${inApp} whose subrole is "AXCloseButton")`),
  entry: () => Bun.file(join(homedir(), 'Library/LaunchAgents', `${ID}.plist`)).text(),
};
const windows = (what: string): Promise<string> =>
  Bun.$`powershell -NoProfile -Command ${`Add-Type -Path '${join(import.meta.dir, 'menus.cs')}'; [Menus]::${what}`}`.text();
const onWindows: Menus = {
  inWindow: (menu, label) => windows(`InWindow(${pid}, '${menu}', '${label}')`),
  everywhere: () => windows('Everywhere()'),
  inTray: (label) => windows(`InTray(${pid}, '${label}')`),
  close: () => windows(`Close(${pid})`),
  entry: () =>
    Bun.$`powershell -NoProfile -Command ${`(Get-Item HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run).GetValue('${ID}')`}`.text(),
};
const person = { darwin: onMac, win32: onWindows }[platform as string] ?? onLinux;

const problems: unknown[] = [];
let entry = '';
const steps: readonly Step[] = [
  ['byHand', () => person.inWindow('Things', 'By hand')],
  ['bySystem', () => person.inWindow('Things', 'All')],
  ['byKey', () => hands.press('Control+j')],
  ['everywhere', person.everywhere],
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
      await person.close();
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
      if (platform === 'linux') await windowOnLinux();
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
  before: [nobody, 'taken', nobody, 'unusable'],
  refused: ['CmdOrCtrl+Shift+8', 'CmdOrCtrl+Nothing'],
  after: [nobody, 'taken', nobody, 'unusable'],
  ...(platform === 'darwin' ? { ofMac: ['taken', 'taken', 'unknown'] } : {}),
  atFirst: false,
  wanted: true,
  atLast: false,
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
  const right = { tray: no, key: no, keys: no, login: no, hide: no, shown: 'visible' };
  if (!Bun.deepEquals({ ...all, ...right }, all)) problems.push({ all, right });
}
if (problems.length === 0) console.error('okeru-webview: the menus do what they should');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
