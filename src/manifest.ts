/** The web app manifest, and the mistakes in it that a browser passes over without a word. */
/* oxlint-disable no-await-in-loop -- the order of the files decides the result, and reading them one by one is quick */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { sizeOf } from './image';

export type Manifest = {
  name?: string;
  short_name?: string;
  id?: string;
  start_url?: string;
  scope?: string;
  display?: 'standalone' | 'fullscreen' | 'minimal-ui' | 'browser';
  background_color?: string;
  theme_color?: string;
  icons?: readonly { src: string; sizes?: string; type?: string; purpose?: string }[];
  [other: string]: unknown;
};

type Place = { folder: string; files: ReadonlySet<string>; base: string };

/** Throws for what stops the app from being installed, and returns what only makes it worse. */
export async function checkManifest(
  manifest: Manifest,
  { folder, files, base }: Place,
): Promise<string[]> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const root = new URL(base, 'https://app.invalid');
  if ((manifest.name ?? manifest.short_name ?? '') === '') errors.push('the manifest has no name');
  if (!['standalone', 'fullscreen', 'minimal-ui'].includes(manifest.display ?? 'browser')) {
    errors.push("`display` has to be 'standalone', 'fullscreen' or 'minimal-ui'");
  }
  const start = new URL(manifest.start_url ?? './', root);
  const scope = new URL(manifest.scope ?? './', start);
  if (!start.href.startsWith(scope.href)) errors.push('`start_url` is outside `scope`');

  const real: { size: number; purpose: string }[] = [];
  for (const icon of manifest.icons ?? []) {
    const at = new URL(icon.src, root);
    if (at.origin !== root.origin) continue;
    const path = decodeURIComponent(at.pathname.slice(root.pathname.length));
    if (!at.pathname.startsWith(root.pathname) || !files.has(path)) {
      errors.push(`the icon ${icon.src} is not in the folder`);
      continue;
    }
    const purpose = icon.purpose ?? 'any';
    if (path.endsWith('.svg')) {
      if (icon.sizes === 'any') real.push({ size: Infinity, purpose });
      continue;
    }
    const size = sizeOf(await readFile(join(folder, path)));
    if (size === undefined) continue;
    const says = `${String(size.width)}x${String(size.height)}`;
    if (!(icon.sizes ?? '').split(/\s+/u).includes(says)) {
      errors.push(
        `the icon ${icon.src} is ${says}, but the manifest says ${icon.sizes ?? 'nothing'}`,
      );
    } else if (size.width === size.height) real.push({ size: size.width, purpose });
    else errors.push(`the icon ${icon.src} is not square`);
  }
  const has = (least: number, purpose: string): boolean =>
    real.some((icon) => icon.size >= least && icon.purpose.split(/\s+/u).includes(purpose));
  if (!has(192, 'any')) errors.push('there is no square icon of 192x192 or more');
  if (!has(512, 'any'))
    warnings.push('there is no icon of 512x512, which Android shows while the app opens');
  if (!has(192, 'maskable')) {
    warnings.push(
      "there is no icon with purpose 'maskable', so Android puts the icon on a white plate",
    );
  }
  if (errors.length > 0)
    throw new Error(
      `okeru: the app cannot be installed\n${errors.map((line) => `  - ${line}`).join('\n')}`,
    );
  return warnings;
}
