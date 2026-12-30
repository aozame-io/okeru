/** What the commands of all packages say when they are written wrong. */
import { basename } from 'node:path';
import { parseArgs, type ParseArgsConfig } from 'node:util';

import { foundIn } from './app/detect';
import { exists } from './folder';
import { didYouMean } from './near';

/** What a setting is called on the command line, where that is not its own name. */
const SETTINGS: Readonly<Record<string, string>> = { outdir: 'out', devices: 'for', sites: 'site' };

/** `parseArgs()`, but an option that there is not is said in words about this command. */
export function argumentsIn<const T extends ParseArgsConfig>(
  config: T,
): ReturnType<typeof parseArgs<T>> {
  try {
    return parseArgs(config);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    const [, name] = /^Unknown option '(-[^']*)'/u.exec(error.message) ?? [];
    if (name === undefined) throw error;
    const known = Object.keys(config.options ?? {});
    const plain = name.replace(/^-+/u, '');
    const near = didYouMean(SETTINGS[plain] ?? plain, known, (option) => `--${option}`);
    throw new Error(`there is no option ${name}${near === '' ? '.' : near} --help lists all`, {
      cause: error,
    });
  }
}

/** Throws for a folder that is not there: the name of a command that was written wrong is taken for one, too. */
export async function lookFor(folder: string, commands: readonly string[]): Promise<void> {
  if (await exists(folder)) return;
  const found = await foundIn('.').catch(() => []);
  const built = found.map((one) => basename(one.folder));
  const near = didYouMean(folder, [...commands, ...built]);
  throw new Error(
    `there is no folder ${folder}${near === '' ? '. Build the app first, or name the folder that the build wrote' : near}`,
  );
}
