import { cp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

import { letIn } from '../../../core/src/app/policy';
import { MARK } from '../../../core/src/folder';
import { aboutIn } from '../model/about';
import { run } from '../run';

export const isMac = process.platform === 'darwin';
/** The folder with all of the app: `pack()` gives the program in it, or the `.app` of a Mac. */
export async function whole(path: string): Promise<string> {
  if (!isMac) {
    const about = await stat(path);
    return about.isFile() ? dirname(path) : path;
  }
  if (path.endsWith('.app')) return path;
  const inside = await readdir(path);
  const app = inside.find((name) => name.endsWith('.app'));
  if (app === undefined) throw new Error(`there is no app in ${path}`);
  return join(path, app);
}
/** A program of another system may hold its files for a moment longer. */
export async function removed(path: string, left = 10): Promise<void> {
  try {
    await rm(path, { recursive: true, force: true });
  } catch {
    // It is among what is temporary
    if (left === 0) return;
    await pause(500);
    await removed(path, left - 1);
  }
}

/** A copy that asks the test what to do. It has a name of its own too, so that it never sees what the real app has stored. */
export async function copyOf(
  app: string,
  folder: string,
  address: string,
): Promise<{ program: string; id: string }> {
  const copy = join(folder, isMac ? basename(app) : 'app');
  await cp(app, copy, { recursive: true, verbatimSymlinks: true });
  const inside = isMac ? join(copy, 'Contents/Resources') : copy;
  const about = await aboutIn(inside);
  if (about === undefined) throw new Error(`there is no app in ${app}`);
  const id = `${about.id}.test-${crypto.randomUUID().slice(0, 8)}`;
  const added = join(inside, 'page.js');
  const [page, driver] = await Promise.all([
    readFile(added, 'utf8'),
    readFile(join(import.meta.dirname, 'driver.js'), 'utf8'),
  ]);
  // The copy speaks with the test
  const connect = [...(about.connect ?? []), new URL(address).origin];
  const wanted = { 'connect-src': new URL(address).origin, 'script-src': "'unsafe-eval'" };
  const names = await readdir(join(inside, 'page'), { recursive: true });
  await Promise.all([
    // It is another app now, and nobody has a newer version of that
    writeFile(
      join(inside, MARK),
      JSON.stringify({ ...about, id, connect, test: true, update: undefined }),
    ),
    writeFile(added, `${page}\n{const AT=${JSON.stringify(address)};${driver}\n}`),
    ...names
      .filter((name) => /\.html?$/iu.test(name))
      .map(async (name) => {
        const path = join(inside, 'page', name);
        const html = await readFile(path, 'utf8');
        const loose = letIn(html, wanted);
        if (loose !== html) await writeFile(path, loose);
      }),
  ]);
  if (isMac) {
    const plist = join(copy, 'Contents/Info.plist');
    const text = await readFile(plist, 'utf8');
    await writeFile(plist, text.replace(`<string>${about.id}</string>`, `<string>${id}</string>`));
    await run('codesign', '--force', '--sign', '-', copy);
  }
  const { program } = about;
  const own = isMac ? join('Contents/MacOS', program) : program;
  return { program: join(copy, process.platform === 'win32' ? `${own}.exe` : own), id };
}
