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
