/** What this package takes from the folder of the app: its part of `okeru.config.ts` or `okeru.config.toml`, and the version in `package.json`. */
import { isAbsolute, join, resolve } from 'node:path';

import { versionIn } from '../../core/src/app/project';
import { configIn, said } from '../../core/src/configFile';
import type { Localized } from '../../core/src/languages';
import { configOf, tell } from './model/options';
import type { PackOptions, WebviewConfig } from './options';

/** Empty where the file says nothing. Its paths are counted from the folder that it is in. */
export async function webviewConfigIn(folder: string): Promise<WebviewConfig> {
  const file = await configIn(folder, 'webview', configOf, tell);
  if (file === undefined) return {};
  const from = (path: string): string => (isAbsolute(path) ? path : join(folder, path));
  const placed = (name: string, path: string | undefined): object =>
    path === undefined ? {} : { [name]: from(path) };
  /** One file for each language. */
  const placedAll = (name: string, paths: Localized | undefined): object =>
    typeof paths === 'object'
      ? {
          [name]: Object.fromEntries(
            Object.entries(paths).map(([language, path]) => [language, from(path)]),
          ),
        }
      : placed(name, paths);
  const { installer, ...app } = said(file.value);
  return {
    ...app,
    ...placed('page', app.page),
    ...placed('outdir', app.outdir),
    ...placed('helper', app.helper),
    ...placed('icon', app.icon),
    ...placed('root', app.root),
    ...(installer === undefined
      ? {}
      : {
          installer: {
            ...said(installer),
            ...placed('outdir', installer.outdir),
            ...placedAll('license', installer.license),
            ...placedAll('welcome', installer.welcome),
            ...placed('picture', installer.picture),
          },
        }),
  };
}

/** What the Vite plugin was given goes before the file. The version is that of the package where neither says one. */
export async function toldIn(
  folder: string,
  given: Partial<PackOptions>,
): Promise<Partial<PackOptions> & { id: string }> {
  const { installer: _installer, ...file } = await webviewConfigIn(folder);
  const { helper } = given;
  const { id, ...rest } = {
    ...file,
    ...said(given),
    ...(helper === undefined ? {} : { helper: resolve(folder, helper) }),
  };
  const root = resolve(folder, rest.root ?? '.');
  if (id === undefined)
    throw new Error(
      '`id` is missing: what the app is called among all apps, such as io.example.app. Say it in okeru.config.ts or okeru.config.toml',
    );
  const version = rest.version ?? (await versionIn(folder));
  return { ...rest, root, id, ...(version === undefined ? {} : { version }) };
}
