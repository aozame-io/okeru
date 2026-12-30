/**
 * Vite takes the types out without a look at them. So before the app is handed out, whatever checks types there is asked whether the page
 * still calls what is written in Rust with what it takes. Mistakes in files that have nothing to do with it are not for here.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { exists } from '../folder';
import { ran, type Ran } from '../ran';
import { reasonOf } from './again';

/** `src/app.ts(1,53): error TS2345: …`, and more about it in lines that begin with a space. */
const MISTAKE = /^(\S.*?)\(\d+,\d+\): error TS\d+: .*(?:\n[ \t].*)*/gmu;
/** Those that know the files of a framework come first. */
const CHECKERS = ['vue-tsc/bin/vue-tsc.js', 'typescript/bin/tsc'];

/** The nearest one that is installed. In a workspace, it lies further up. */
async function installed(folder: string): Promise<string | undefined> {
  const paths = CHECKERS.map((path) => join(folder, 'node_modules', path));
  const are = await Promise.all(paths.map((path) => exists(path)));
  const found = paths.find((_, at) => are[at] === true);
  const above = dirname(folder);
  return found ?? (above === folder ? undefined : installed(above));
}
async function checked(folder: string, project: string): Promise<Ran | undefined> {
  const path = await installed(folder);
  if (path === undefined) {
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- Node で動くときは無い
    const bun = process.versions.bun === undefined ? 'bun' : process.execPath;
    const args = ['check', '--no-script', '--no-pretty', '--all'];
    // Whoever has neither has no types to check
    return ran(bun, args, { cwd: folder }).catch(() => undefined);
  }
  // Only `-b` looks at the projects that this one refers to
  const isSeveral = /"references"\s*:/u.test(await readFile(project, 'utf8'));
  const how = isSeveral ? ['-b', '--noEmit'] : ['--noEmit'];
  return ran(process.execPath, [path, ...how, '--pretty', 'false'], { cwd: folder });
}

/**
 * While the app is being made: a page half written is still to be seen, so what does not fit is only told. The one who has changed Rust may
 * not have the file open where it is called.
 */
export async function tellCalls(
  module: string,
  folder: string,
  tell: (note: string) => void,
): Promise<void> {
  try {
    await checkCalls(module, folder, tell);
  } catch (error) {
    tell(reasonOf(error));
  }
}

/** Throws when a file of the app that imports `module` does not fit to its types. */
export async function checkCalls(
  module: string,
  folder: string,
  tell: (note: string) => void,
): Promise<void> {
  const project = join(folder, 'tsconfig.json');
  if (!(await exists(project))) return;
  const said = await checked(folder, project);
  if (said === undefined || said.code === 0) return;
  const mistakes = [...said.out.matchAll(MISTAKE)];
  if (mistakes.length === 0) {
    tell(`the types were not checked: ${said.out || said.error}`);
    return;
  }
  const files = [...new Set(mistakes.map(([, file = '']) => file))];
  const texts = await Promise.all(
    files.map((file) => readFile(resolve(folder, file), 'utf8').catch(() => '')),
  );
  const own = new Set(files.filter((_, at) => texts[at]?.includes(module) === true));
  const wrong = mistakes.filter(([, file = '']) => own.has(file)).map(([line]) => line);
  if (wrong.length > 0)
    throw new Error(`the page does not fit to the functions of ${module}:\n${wrong.join('\n')}`);
}
