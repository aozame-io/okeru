/** The window as the system shows it, from outside of the app: to find it, and to press the button that closes it. */
import { join } from 'node:path';

import { events } from './hands';

const python = process.env['PYTHON'] ?? '/usr/bin/python3';
/** The window, once it is there to be seen. */
export async function windowOnLinux(pid: string): Promise<string> {
  const said = await Bun.$`xdotool search --sync --onlyvisible --pid ${pid}`.text();
  return said.trim().split('\n').at(-1) ?? '';
}
/** What `menus.cs` can do. */
export const windows = (what: string): Promise<string> =>
  Bun.$`powershell -NoProfile -Command ${`Add-Type -Path '${join(import.meta.dir, 'menus.cs')}'; [Menus]::${what}`}`.text();
/** For System Events. */
export const appOnMac = (pid: string): string => `(first process whose unix id is ${pid})`;

export async function closeWindow(pid: string): Promise<void> {
  const { platform } = process;
  if (platform === 'win32') await windows(`Close(${pid})`);
  else if (platform === 'darwin')
    await events(
      `click (first button of window 1 of ${appOnMac(pid)} whose subrole is "AXCloseButton")`,
    );
  else
    await Bun.$`${python} ${join(import.meta.dir, 'close.py')} ${await windowOnLinux(pid)}`.quiet();
}

/** Chooses it in the menu of the icon of an app in the Dock. */
export async function chooseInDock(app: string, label: string): Promise<void> {
  const icon = `(first UI element of list 1 of process "Dock" whose name is "${app}")`;
  await events(`perform action "AXShowMenu" of ${icon}`);
  await Bun.sleep(1500);
  await events(`click menu item "${label}" of menu 1 of ${icon}`);
}
/** How many of the lists that Windows keeps for the icons in the taskbar have the entry of the sample. */
export async function jumpLists(): Promise<number> {
  const folder = join(process.env['APPDATA'] ?? '', 'Microsoft/Windows/Recent/CustomDestinations');
  const names = await Array.fromAsync(new Bun.Glob('*.customDestinations-ms').scan(folder));
  const lists = await Promise.all(names.map((name) => Bun.file(join(folder, name)).arrayBuffer()));
  const entry = Buffer.from('--open=/index.html?from=icon', 'utf16le');
  return lists.filter((list) => Buffer.from(list).includes(entry)).length;
}
