/** While the app is being made: when the maker writes in the crate of the helper, the new one takes the place of the one before. */
import { copyFile, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { buildAgain, type Serving } from '../../core/src/rust/again';
import { tellCalls } from '../../core/src/rust/typeCheck';
import { ENDING } from './about';
import { MODULE, prepared } from './helperTypes';
import { tell } from './model/options';

type Helper = {
  /** The folder of the crate. */
  crate: string;
  /** Those of the crates that it is made of. */
  folders: readonly string[];
  /** That of the app, where the module goes. */
  folder: string;
  /** Where the program lies in the app that is open. */
  beside: string;
};

/** One that runs cannot be written over on Windows, but it can be called something else. */
async function put(program: string, beside: string, number: number): Promise<void> {
  const now = join(dirname(beside), `helper-${String(number)}${ENDING}`);
  await copyFile(program, now);
  await rename(beside, `${now}.old`);
  try {
    await rename(now, beside);
  } catch (error) {
    await rename(`${now}.old`, beside);
    throw error;
  }
}

export function renewing(server: Serving, { crate, folder, beside, ...first }: Helper): void {
  let { folders } = first;
  let count = 0;
  buildAgain(server, {
    plugin: 'okeru-webview',
    folders: () => folders,
    async build() {
      const made = await prepared(crate, folder, true);
      if (made === undefined) return false;
      ({ folders } = made);
      count += 1;
      await put(made.program, beside, count);
      tell(
        made.isKnown ? 'the helper is new' : 'the helper is built. Open the app again to use it',
      );
      if (made.hasOtherTypes) void tellCalls(MODULE, folder, tell);
      // Its functions are others
      return made.isChanged;
    },
  });
}
