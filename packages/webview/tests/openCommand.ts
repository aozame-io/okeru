import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

import { ends, found, type Made } from './made';
import { opensLink } from './openLink';

type Check = (what: string, isRight: boolean) => void;
const { platform } = process;
/** A Mac knows an app that it has never seen only after this. */
export const SERVICES =
  '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

/** Where a terminal looks that is opened now. */
async function terminal({ env }: Made): Promise<NodeJS.ProcessEnv> {
  const more = {
    linux: () => join(homedir(), '.local/bin'),
    darwin: () => '/usr/local/bin',
    win32: () =>
      Bun.$`powershell -NoProfile -Command ${"[Environment]::GetEnvironmentVariable('Path', 'User')"}`.text(),
  }[platform as string];
  const own = await more?.();
  const all = [process.env['PATH'], own?.trim()];
  // On Windows it may be there as `Path`, and only one of them counts
  const others = Object.entries(env).filter(([name]) => name.toUpperCase() !== 'PATH');
  return { ...Object.fromEntries(others), PATH: all.join(delimiter) };
}
const run = (command: string, env: NodeJS.ProcessEnv, cwd: string): Promise<number> => {
  const shell = platform === 'win32' ? ['cmd', '/d', '/c'] : ['sh', '-c'];
  return Bun.spawn([...shell, command], { env, cwd, stdio: ['ignore', 'inherit', 'inherit'] })
    .exited;
};

/** The page has a terminal find the app. Then `sample a.txt` opens a file in the folder of that terminal, with the app that runs. */
async function opensByCommand(made: Made, check: Check, program: string): Promise<void> {
  // Without it a Mac asks for a password, which nobody types here
  if (platform === 'darwin')
    await Bun.$`sudo mkdir -p /usr/local/bin && sudo chown ${process.env['USER'] ?? ''} /usr/local/bin`;
  const file = join(made.folder, 'command.txt');
  await Promise.all([Bun.write(file, 'first'), Bun.write(join(made.folder, 'through.txt'), 'x')]);
  const app = made.openAt(program, file);
  await found(file, (said): said is object => 'next' in said);
  const env = await terminal(made);
  const began = performance.now();
  check('a terminal knows the command', (await run('sample through.txt', env, made.folder)) === 0);
  check('the terminal is free again', performance.now() - began < 10_000);
  const { said } = await found(
    file,
    (one): one is { said: unknown[] } => 'next' in one && one.next === 'end',
  );
  const expected = [false, true, false, true, ...(platform === 'darwin' ? [false] : [])];
  check(`the page puts it there: ${said.join(' ')}`, Bun.deepEquals(said, expected));
  check('it is the app that ran', await ends(app));
}
/** `open`: how the system opens a link. */
export async function opensFromOutside(
  made: Made,
  check: Check,
  program: string,
  open: readonly string[],
): Promise<void> {
  await opensLink(made, check, program, open);
  await opensByCommand(made, check, program);
}
/** After the app is removed. */
export async function hasNoCommand(made: Made, check: Check): Promise<void> {
  const env = await terminal(made);
  const ask = platform === 'win32' ? 'where sample' : 'command -v sample';
  check('the command is gone', (await run(ask, env, made.folder)) !== 0);
}
