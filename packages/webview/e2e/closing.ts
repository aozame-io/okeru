/**
 * Closes the last window of an app that stays, brings it back as a person does, and ends it: `mise run test:window -- closing`. A window that was put
 * away must never be lost.
 */
import { join } from 'node:path';

import { desktop } from './with/desktop';
import { appOnMac, chooseInDock, closeWindow, jumpLists } from './with/frame';
import { events, goThrough, hands, picture } from './with/hands';
import { ends, make } from './with/made';

const { platform } = process;
const linux = platform === 'linux' ? await desktop('tray.py') : undefined;
await using made = await make(
  ['tray'],
  linux === undefined ? {} : { DBUS_SESSION_BUS_ADDRESS: linux.address },
);
const file = join(made.folder, 'closing.txt');
await Bun.write(file, 'first');
const app = made.open(file);
const pid = String(app.pid);
const problems: unknown[] = [];

/** Closes it, and it goes on. On a Mac it says whether the app is in the Dock then. */
async function putAway(name: string, isInDock: boolean): Promise<void> {
  await closeWindow(pid);
  await Bun.sleep(2000);
  if (app.exitCode !== null) problems.push(`${name}: it has ended`);
  if (platform !== 'darwin') return;
  const kind = await Bun.$`lsappinfo info -only ApplicationType ${pid}`.text();
  const shown =
    await Bun.$`osascript -e ${`tell application "System Events" to get count of windows of ${appOnMac(pid)}`}`.text();
  console.error(name, kind.trim(), shown.trim());
  if (kind.includes('Foreground') !== isInDock) problems.push({ name, kind });
  if (shown.trim() !== '0') problems.push({ name, shown });
}
/** Opens the app again. No second one may run then. */
async function comeBack(name: string): Promise<void> {
  if (platform === 'darwin') await Bun.$`open ${made.app}`;
  else if (!(await ends(made.open()))) problems.push(`${name}: a second one has begun`);
  await Bun.sleep(2000);
}
await goThrough(file, [
  [
    'dock',
    async () => {
      await putAway('dock', true);
      await comeBack('dock');
      await hands.press('a');
    },
  ],
  [
    'icon',
    async () => {
      if (platform === 'darwin') return chooseInDock('Sample', 'Another window');
      if (platform === 'win32' && (await jumpLists()) === 0) problems.push('no list for the icon');
      // What Windows and the bars of Linux do when the entry is chosen
      if (!(await ends(made.open('--open=/index.html?from=icon'))))
        problems.push('icon: a second one has begun');
    },
  ],
  [
    'tray',
    async () => {
      await putAway('tray', false);
      await comeBack('tray');
      await hands.press('a');
    },
  ],
  [
    'without',
    async () => {
      await putAway('without', true);
      // The taskbar closes it once more, and a Mac has it in the menu
      if (platform === 'darwin') {
        await comeBack('without');
        await events('keystroke "q" using command down');
      } else await closeWindow(pid);
    },
  ],
]);
if (!(await ends(app))) problems.push('it does not end');
await linux?.end();
if (problems.length === 0) console.error('okeru-webview: the app stays and ends as it should');
else {
  await picture('closing');
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
