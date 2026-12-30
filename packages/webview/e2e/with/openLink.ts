import { join } from 'node:path';

import { ends, found, type Made } from './made';

export const LINK = 'okerusample://item/3?a=1&b=2';

/** The system opens the app with one of its links. The one that runs takes it, and shows it in another window. */
export async function opensLink(
  made: Made,
  check: (what: string, isRight: boolean) => void,
  program: string,
  open: readonly string[],
): Promise<void> {
  const file = join(made.folder, 'link.txt');
  await Bun.write(file, 'first');
  const app = made.openAt(program, file);
  await found(file, (said): said is object => 'next' in said);
  await Bun.spawn([...open], { env: made.env, stdio: ['ignore', 'inherit', 'inherit'] }).exited;
  const { link } = await found(
    file,
    (said): said is { link: string } => 'next' in said && said.next === 'end',
  );
  check(`the system opens its links with it: ${link}`, link === LINK && (await ends(app)));
}
