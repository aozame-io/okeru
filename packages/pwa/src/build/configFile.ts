/** What this package takes from `okeru.config.ts` or `okeru.config.toml` in the folder of the app. */
import { resolve } from 'node:path';

import { configIn, type Read, reasonOf, said } from '../../../core/src/configFile';
import { optionsIn } from './model/options';
import type { FinishOptions } from './options';

const tell = (note: string): void => {
  console.warn(`okeru: ${note}`);
};

/** What the file says to `@okeru/pwa`. Its paths are counted from the folder that it is in. */
export async function pwaConfigIn(folder: string): Promise<Read<FinishOptions> | undefined> {
  let read: Read<FinishOptions> | undefined;
  try {
    read = await configIn(folder, 'pwa', optionsIn, tell);
  } catch (error) {
    throw new Error(`okeru: ${reasonOf(error)}`, { cause: error });
  }
  if (read === undefined) return undefined;
  const { root, icon, addToWorker, also, ...rest } = said(read.value);
  const from = (path: string): string => resolve(folder, path);
  return {
    path: read.path,
    value: {
      ...rest,
      ...(root === undefined ? {} : { root: from(root) }),
      ...(icon === undefined ? {} : { icon: resolve(from(root ?? '.'), icon) }),
      ...(addToWorker === undefined ? {} : { addToWorker: from(addToWorker) }),
      ...(also === undefined
        ? {}
        : {
            also: Object.fromEntries(
              Object.entries(also).map(([address, other]) => [address, from(other)]),
            ),
          }),
    },
  };
}
