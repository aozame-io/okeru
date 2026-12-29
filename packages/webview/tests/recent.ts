/** What the system shows as opened last with the app. Each system keeps it in a file of its own. The window to choose a file does not write there. */
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { ID, type Made } from './made';

const LONGEST = 15_000;

/** Where the list is, which files there may have it, and how a path is written in it. */
function place({ env }: Made): [folder: string, files: string, written: (path: string) => Buffer] {
  if (process.platform === 'win32') {
    const folder = join(
      process.env['APPDATA'] ?? '',
      'Microsoft/Windows/Recent/CustomDestinations',
    );
    return [folder, '*.customDestinations-ms', (path) => Buffer.from(basename(path), 'utf16le')];
  }
  if (process.platform === 'darwin') {
    const lists = 'Library/Application Support/com.apple.sharedfilelist';
    const folder = join(homedir(), lists, 'com.apple.LSSharedFileList.ApplicationRecentDocuments');
    return [folder, `${ID}.sfl*`, (path) => Buffer.from(basename(path))];
  }
  return [
    env['XDG_DATA_HOME'] ?? '',
    'recently-used.xbel',
    (path) => Buffer.from(`${pathToFileURL(path).href}"`),
  ];
}

/** Whether all of them are in it, within a while: the system writes it when it finds the time. */
export async function areRecent(
  made: Made,
  paths: readonly string[],
  end = Date.now() + LONGEST,
): Promise<boolean> {
  const [folder, name, written] = place(made);
  const files = await Array.fromAsync(new Bun.Glob(name).scan(folder)).catch(() => []);
  const lists = await Promise.all(
    files.map(async (file) => Buffer.from(await Bun.file(join(folder, file)).arrayBuffer())),
  );
  if (paths.every((path) => lists.some((list) => list.includes(written(path))))) return true;
  if (Date.now() > end) {
    console.error(`okeru-webview: ${String(files.length)} lists in ${folder} have not all of them`);
    return false;
  }
  await Bun.sleep(200);
  return areRecent(made, paths, end);
}
