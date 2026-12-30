/** What this package takes from `okeru.config.ts` in the folder of the app. */
import { resolve } from 'node:path';

import { versionIn } from '../../core/src/app/project';
import { configIn, said } from '../../core/src/configFile';
import { configOf, tell } from './model/options';
import type { MobileConfig, PackOptions } from './options';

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

/** What was said goes before the file. The version is that of the package where neither says one. */
export async function toldIn(
  folder: string,
  given: Partial<PackOptions>,
): Promise<Partial<PackOptions> & { id: string }> {
  const { id, ...rest } = { ...(await mobileConfigIn(folder)), ...said(given) };
  if (id === undefined)
    throw new Error(
      '--id is missing, and there is no `id` in okeru.config.ts or okeru.config.toml: what the app is called among all apps, such as io.example.app',
    );
  return { ...rest, id, ...said({ version: rest.version ?? (await versionIn(folder)) }) };
}
