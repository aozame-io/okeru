/** Chooses the entry of the app in the menu that the system shows for a file. For install.ts: it is there once the app is installed. */
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { ENTRY, found, type Made } from './made';

export type Check = (what: string, isRight: boolean) => void;
export const ENDING = '.okerusample';

const isFromMenu = (said: object): said is object => 'from' in said;
/** A new file for it. The page writes into it once it has it. */
async function fileFor({ folder }: Made): Promise<string> {
  const file = join(folder, `menu${ENDING}`);
  await Bun.write(file, 'first');
  return file;
}

/** The app is not open. The Mac opens it for the file, with no other window: else it would not end when this one is closed. */
export async function chosenOnMac(made: Made, app: string, check: Check): Promise<void> {
  const own = join(homedir(), 'Applications/Sample.app');
  await mkdir(join(homedir(), 'Applications'), { recursive: true });
  await Bun.$`cp -R ${app} ${own}`;
  const services =
    '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework';
  await Bun.$`${join(services, 'Support/lsregister')} -f ${own}`.quiet();
  await Bun.$`/System/Library/CoreServices/pbs -update`.nothrow().quiet();
  await Bun.sleep(3000);
  const { stdout, stderr } = await Bun.$`/System/Library/CoreServices/pbs -dump_pboard`
    .nothrow()
    .quiet();
  const listed = `${stdout.toString()}${stderr.toString()}`;
  const at = listed.indexOf(ENTRY);
  console.error(
    at === -1 ? 'the Mac does not list it' : listed.slice(Math.max(0, at - 600), at + 900),
  );
  const file = await fileFor(made);
  const script = join(import.meta.dir, 'service.swift');
  const { exitCode } = await Bun.$`swift ${script} ${ENTRY} ${file}`.nothrow();
  check('the menu of a file has the app', exitCode === 0);
  if (exitCode === 0) await found(file, isFromMenu);
  await Bun.sleep(3000);
  const left = await Bun.$`pgrep -f ${own}`.nothrow().text();
  check(`it opened no other window: ${left.trim()}`, left.trim() === '');
  await Bun.$`rm -rf ${own}`;
}

/** What Explorer shows for the file, and what it does when that is chosen. Gives back what looks whether it is gone. */
export async function chosenOnWindows(
  made: Made,
  shell: (script: string) => Promise<string>,
  check: Check,
): Promise<() => Promise<void>> {
  const file = await fileFor(made);
  const verbs = `(New-Object -ComObject Shell.Application).Namespace('${made.folder}').ParseName('menu${ENDING}').Verbs()`;
  // An `&` underlines the next letter, so there are two for one
  const label = ENTRY.replaceAll('&', '&&');
  const entries = async (): Promise<string[]> => {
    const said = await shell(`${verbs} | ForEach-Object Name`);
    return said.split(/\r?\n/u);
  };
  const shown = await entries();
  check(`the menu of a file has the app: ${shown.join(', ')}`, shown.includes(label));
  await shell(`(${verbs} | Where-Object Name -eq '${label}').DoIt(); Start-Sleep 5`);
  await found(file, isFromMenu);
  await Bun.sleep(3000);
  return async () => {
    const left = await entries();
    check('it is gone from the menu of a file', !left.includes(label));
    const key = `HKCU:\\Software\\Classes\\SystemFileAssociations\\${ENDING}`;
    check('nothing is left of that', (await shell(`Test-Path '${key}'`)) === 'False');
  };
}
