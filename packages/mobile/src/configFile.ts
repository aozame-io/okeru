/** What this package takes from `okeru.config.ts` in the folder of the app. */
import { resolve } from 'node:path';

import { configIn, said } from '../../core/src/configFile';
import { configOf, tell } from './model/options';
import type { MobileConfig } from './options';

/** Empty where the file says nothing. Its paths are counted from the folder that it is in. */
export async function mobileConfigIn(folder: string): Promise<MobileConfig> {
  const file = await configIn(folder, 'mobile', configOf, tell);
  if (file === undefined) return {};
  const all = said(file.value);
  const { page, outdir, icon } = all;
  const paths = Object.entries(said({ page, outdir, icon }));
  return {
    ...all,
    ...Object.fromEntries(paths.map(([name, path]) => [name, resolve(folder, path)])),
  };
}
