/** The web app manifest, and the mistakes in it that a browser passes over without a word. */
/* oxlint-disable no-await-in-loop -- the order of the files decides the result, and reading them one by one is quick */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { sizeOf } from './image';

type Image = { src: string; sizes?: string; type?: string; purpose?: string };
type Display = 'standalone' | 'fullscreen' | 'minimal-ui' | 'browser';
export type Manifest = {
  name?: string;
  short_name?: string;
  description?: string;
  /** What the app is known by. Left out, it is `start_url`, which then may never change. */
  id?: string;
  /** Left out, the folder of the app. */
  start_url?: string;
  scope?: string;
  /** Left out, 'standalone'. */
  display?: Display;
  display_override?: readonly (Display | 'window-controls-overlay' | 'tabbed')[];
  orientation?:
    | 'any'
    | 'natural'
    | 'portrait'
    | 'portrait-primary'
    | 'portrait-secondary'
    | 'landscape'
    | 'landscape-primary'
    | 'landscape-secondary';
  background_color?: string;
  theme_color?: string;
  lang?: string;
  dir?: 'ltr' | 'rtl' | 'auto';
  categories?: readonly string[];
  /** Left out, they are made of the picture named as `icon`. */
  icons?: readonly Image[];
  screenshots?: readonly (Omit<Image, 'purpose'> & {
    form_factor?: 'wide' | 'narrow';
    label?: string;
  })[];
  shortcuts?: readonly {
    name: string;
    url: string;
    short_name?: string;
    description?: string;
    icons?: readonly Image[];
  }[];
  share_target?: {
    action: string;
    method?: 'GET' | 'POST';
    enctype?: 'application/x-www-form-urlencoded' | 'multipart/form-data';
    params: {
      title?: string;
      text?: string;
      url?: string;
      files?:
        | { name: string; accept: string | readonly string[] }
        | readonly { name: string; accept: string | readonly string[] }[];
    };
  };
  file_handlers?: readonly {
    action: string;
    accept: Readonly<Record<string, string | readonly string[]>>;
    icons?: readonly Image[];
    launch_type?: 'single-client' | 'multiple-clients';
  }[];
  protocol_handlers?: readonly { protocol: string; url: string }[];
  launch_handler?: { client_mode: string | readonly string[] };
  prefer_related_applications?: boolean;
  related_applications?: readonly { platform: string; url?: string; id?: string }[];
  [other: string]: unknown;
};

type Place = { folder: string; files: ReadonlySet<string>; base: string };
type Size = { width: number; height: number };

const text = ({ width, height }: Size): string => `${String(width)}x${String(height)}`;
/** What somebody wrote as a list, which may be anything. */
export const listOf = <T>(value: readonly T[] | undefined): readonly T[] => {
  const given: unknown = value;
  return Array.isArray(given) && value !== undefined ? value : [];
};
/** The schemes a web app may open without `web+` in front. */
const SCHEMES =
  /^(?:web\+[a-z]+|bitcoin|ethereum|ftps?|geo|im|ircs?|magnet|mailto|matrix|mms|news|nntp|openpgp4fpr|sftp|sips?|sms(?:to)?|ssh|tel|urn|webcal|wtai|xmpp)$/u;

/** Throws for what stops the app from being installed, and returns what only makes it worse. */
export async function checkManifest(
  manifest: Manifest,
  { folder, files, base }: Place,
): Promise<string[]> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const root = new URL(base, 'https://app.invalid');
  if ((manifest.name ?? manifest.short_name ?? '') === '') {
    errors.push('the manifest has no name. Add `name`');
  }
  if (!['standalone', 'fullscreen', 'minimal-ui'].includes(manifest.display ?? 'browser')) {
    errors.push("`display` has to be 'standalone', 'fullscreen' or 'minimal-ui'");
  }
  if (manifest.prefer_related_applications === true) {
    errors.push('`prefer_related_applications` is true, which offers the app of a store instead');
  }
  const start = new URL(manifest.start_url ?? './', root);
  const scope = new URL(manifest.scope ?? './', start.origin === root.origin ? start : root);
  if (start.origin !== root.origin) errors.push('`start_url` is on another site');
  else if (!start.href.startsWith(scope.href)) errors.push('`start_url` is outside `scope`');
  else if (!start.href.startsWith(root.href)) {
    warnings.push(
      `\`start_url\` is ${start.pathname}, outside ${root.pathname} where the app is served, so it does not open without a network`,
    );
  }
  // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
  for (const name of ['theme_color', 'background_color'] as const) {
    const colour = manifest[name];
    if (
      colour?.startsWith('#') === true &&
      !/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/iu.test(colour)
    ) {
      warnings.push(`\`${name}\` is ${colour}, which is not a colour`);
    }
  }

  /** The size a picture really has. Says what is wrong with it into `wrong`. */
  async function look(image: Image, what: string, wrong: string[]): Promise<Size | undefined> {
    const at = new URL(image.src, root);
    if (at.origin !== root.origin) return undefined;
    const path = decodeURIComponent(at.pathname.slice(root.pathname.length));
    if (!at.pathname.startsWith(root.pathname) || !files.has(path)) {
      wrong.push(`${what} ${image.src} is not in the folder`);
      return undefined;
    }
    if (path.endsWith('.svg')) {
      return image.sizes === 'any' ? { width: Infinity, height: Infinity } : undefined;
    }
    const size = sizeOf(await readFile(join(folder, path)));
    if (size === undefined) {
      wrong.push(`${what} ${image.src} is not a PNG, JPEG, WebP or SVG`);
      return undefined;
    }
    if (!(image.sizes ?? '').split(/\s+/u).includes(text(size))) {
      wrong.push(
        `${what} ${image.src} is ${text(size)}, but the manifest says ${image.sizes ?? 'nothing'}. Write \`sizes: '${text(size)}'\``,
      );
      return undefined;
    }
    return size;
  }

  const real: { size: number; purpose: string }[] = [];
  // oxlint-disable-next-line no-restricted-syntax -- one after another, so that the warnings keep their order
  for (const icon of listOf(manifest.icons)) {
    const size = await look(icon, 'the icon', errors);
    if (size === undefined) continue;
    if (size.width === size.height) {
      real.push({ size: size.width, purpose: icon.purpose ?? 'any' });
    } else {
      errors.push(`the icon ${icon.src} is not square`);
    }
    if (/\bany\b/u.test(icon.purpose ?? '') && /\bmaskable\b/u.test(icon.purpose ?? '')) {
      warnings.push(
        `the icon ${icon.src} is both 'any' and 'maskable', so it is too small in one place or cut in the other. Use two pictures`,
      );
    }
  }
  const has = (least: number, purpose: string): boolean =>
    real.some((icon) => icon.size >= least && icon.purpose.split(/\s+/u).includes(purpose));
  const how = 'Name a picture as `icon` and okeru makes it';
  if (!has(192, 'any')) {
    errors.push(
      listOf(manifest.icons).length === 0
        ? 'there are no icons. Put a square PNG of 1024x1024 named icon.png beside package.json, or name it as `icon`'
        : `there is no square icon of 192x192 or more. ${how}`,
    );
  }
  if (!has(512, 'any'))
    warnings.push(`there is no icon of 512x512, which Android shows while the app opens. ${how}`);
  if (!has(192, 'maskable')) {
    warnings.push(
      `there is no icon with purpose 'maskable', so Android puts the icon on a white plate. ${how}`,
    );
  }

  const shapes = new Map<string, Size>();
  // oxlint-disable-next-line no-restricted-syntax -- each is compared with the first of its form
  for (const shot of listOf(manifest.screenshots)) {
    const size = await look(shot, 'the screenshot', warnings);
    if (size === undefined || size.width === Infinity) continue;
    const [short = 0, long = 0] = [size.width, size.height].toSorted((one, other) => one - other);
    if (short < 320 || long > 3840 || long > short * 2.3) {
      warnings.push(
        `the screenshot ${shot.src} is ${text(size)}, and is not shown. Sides are 320 to 3840, and the long one at most 2.3 times the short one`,
      );
    }
    const form = shot.form_factor ?? 'narrow';
    const first = shapes.get(form) ?? size;
    shapes.set(form, first);
    // A dot more or less comes from rounding
    if (
      Math.abs(first.width * size.height - size.width * first.height) >
      Math.max(first.height, size.height)
    ) {
      warnings.push(
        `the screenshot ${shot.src} has another shape than the first '${form}' one, and is not shown`,
      );
    }
  }

  const inside = (address: string, what: string): void => {
    if (!new URL(address, root).href.startsWith(scope.href)) {
      warnings.push(`${what} opens ${address}, outside \`scope\`, and is left out`);
    }
  };
  // oxlint-disable-next-line no-restricted-syntax -- one after another, so that the warnings keep their order
  for (const { name, url, icons } of listOf(manifest.shortcuts)) {
    inside(url, `the shortcut "${name}"`);
    // oxlint-disable-next-line no-restricted-syntax -- as above
    for (const icon of listOf(icons)) await look(icon, 'the shortcut icon', warnings);
  }
  const share = manifest.share_target;
  if (share !== undefined) {
    inside(share.action, '`share_target`');
    if (
      share.params.files !== undefined &&
      (share.method !== 'POST' || share.enctype !== 'multipart/form-data')
    ) {
      warnings.push(
        "`share_target` takes files only with method 'POST' and enctype 'multipart/form-data'",
      );
    }
  }
  // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
  for (const { action, accept } of listOf(manifest.file_handlers)) {
    inside(action, '`file_handlers`');
    // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
    for (const ending of Object.values(accept).flat()) {
      if (!ending.startsWith('.')) {
        warnings.push(`\`file_handlers\` has the file ending '${ending}'. Write '.${ending}'`);
      }
    }
  }
  // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
  for (const { protocol, url } of listOf(manifest.protocol_handlers)) {
    inside(url, '`protocol_handlers`');
    if (!SCHEMES.test(protocol)) {
      warnings.push(`the protocol '${protocol}' is not allowed. Call it 'web+${protocol}'`);
    }
    if (!url.includes('%s')) {
      warnings.push(`the protocol '${protocol}' has no %s in \`url\`, where the address goes`);
    }
  }
  if (errors.length > 0)
    throw new Error(
      `okeru: the app cannot be installed\n${errors.map((line) => `  - ${line}`).join('\n')}`,
    );
  return warnings;
}
