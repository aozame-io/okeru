/** What this package takes from the folder of the app: its part of `okeru.config.ts`, and the version in `package.json`. */
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import { configIn, said } from '../../pwa/src/configFile';
import { readJson } from '../../pwa/src/model/read';
import { PackageVersion } from './model/names';
import { configOf, tell } from './model/options';
import type { WebviewConfig } from './options';

/** Empty where the file says nothing. Its paths are counted from the folder that it is in. */
export async function webviewConfigIn(folder: string): Promise<WebviewConfig> {
  const file = await configIn(folder, 'webview', configOf, tell);
  if (file === undefined) return {};
  const placed = (name: string, path: string | undefined): object =>
    path === undefined ? {} : { [name]: isAbsolute(path) ? path : join(folder, path) };
  const { installer, ...app } = said(file.value);
  return {
    ...app,
    ...placed('page', app.page),
    ...placed('outdir', app.outdir),
    ...(installer === undefined
      ? {}
      : {
          installer: {
            ...said(installer),
            ...placed('outdir', installer.outdir),
            ...placed('license', installer.license),
            ...placed('welcome', installer.welcome),
            ...placed('picture', installer.picture),
          },
        }),
  };
}

export async function versionIn(folder: string): Promise<string | undefined> {
  const text = await readFile(join(folder, 'package.json'), 'utf8').catch(() => '');
  return readJson(PackageVersion, text)?.version;
}
