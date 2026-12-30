/** What this package takes from the folder of the app: its part of `okeru.config.ts` or `okeru.config.toml`, and the version in `package.json`. */
import { readFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';

import { configIn, said } from '../../pwa/src/configFile';
import { readJson } from '../../pwa/src/model/read';
import { PackageVersion } from './model/names';
import { configOf, tell } from './model/options';
import type { PackOptions, WebviewConfig } from './options';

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
    ...placed('helper', app.helper),
    ...placed('icon', app.icon),
    ...placed('root', app.root),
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
