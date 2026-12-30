/** The web app manifest, and the mistakes in it that a browser passes over without a word. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { sizeOf } from '../picture/size';

type Image = { src: string; sizes?: string; type?: string; purpose?: string };
type Display = 'standalone' | 'fullscreen' | 'minimal-ui' | 'browser';
/** By language: `{ ja: 'メモ', ar: { value: 'مذكرات', dir: 'rtl' } }`. */
type ByLanguage = Readonly<
  Record<string, string | { value: string; lang?: string; dir?: 'ltr' | 'rtl' | 'auto' }>
>;
export type Manifest = {
  name?: string;
  /** The name in other languages: `{ ja: 'メモ' }`. Browsers that do not know it take `name`. */
  name_localized?: ByLanguage;
  short_name?: string;
  short_name_localized?: ByLanguage;
  description?: string;
  description_localized?: ByLanguage;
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
  /** What takes the place of the colours above where the system is dark. */
  color_scheme_dark?: { background_color?: string; theme_color?: string };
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
    name_localized?: ByLanguage;
    url: string;
    short_name?: string;
    short_name_localized?: ByLanguage;
    description?: string;
    description_localized?: ByLanguage;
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
  (['theme_color', 'background_color'] as const).forEach((name) => {
    [manifest[name], manifest.color_scheme_dark?.[name]].forEach((colour) => {
      if (
        colour?.startsWith('#') === true &&
        !/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/iu.test(colour)
      ) {
        warnings.push(`\`${name}\` is ${colour}, which is not a colour`);
      }
    });
  });

  /** The size a picture really has, or what is wrong with it. */
  async function look(image: Image, what: string): Promise<{ size?: Size; wrong?: string }> {
    const at = new URL(image.src, root);
    if (at.origin !== root.origin) return {};
    const path = decodeURIComponent(at.pathname.slice(root.pathname.length));
    if (!at.pathname.startsWith(root.pathname) || !files.has(path)) {
      return { wrong: `${what} ${image.src} is not in the folder` };
    }
    if (path.endsWith('.svg')) {
      return image.sizes === 'any' ? { size: { width: Infinity, height: Infinity } } : {};
    }
    const size = sizeOf(await readFile(join(folder, path)));
    if (size === undefined) {
      return { wrong: `${what} ${image.src} is not a PNG, JPEG, WebP or SVG` };
    }
    if (!(image.sizes ?? '').split(/\s+/u).includes(text(size))) {
      return {
        wrong: `${what} ${image.src} is ${text(size)}, but the manifest says ${image.sizes ?? 'nothing'}. Write \`sizes: '${text(size)}'\``,
      };
    }
    return { size };
  }
  /** All of them at once, in their order. */
  const lookAt = <T extends Image>(
    images: readonly T[],
    what: string,
  ): Promise<{ image: T; size?: Size; wrong?: string }[]> =>
    Promise.all(images.map(async (image) => ({ image, ...(await look(image, what)) })));

  const real: { size: number; purpose: string }[] = [];
  const icons = await lookAt(manifest.icons ?? [], 'the icon');
  icons.forEach(({ image: icon, size, wrong }) => {
    if (wrong !== undefined) errors.push(wrong);
    if (size === undefined) return;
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
  });
  const has = (least: number, purpose: string): boolean =>
    real.some((icon) => icon.size >= least && icon.purpose.split(/\s+/u).includes(purpose));
  const how = 'Name a picture as `icon` and okeru makes it';
  if (!has(192, 'any')) {
    errors.push(
      (manifest.icons ?? []).length === 0
        ? 'there are no icons. Put icon.svg, or a square icon.png of 1024x1024, into public (static in SvelteKit), or name it as `icon`'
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
  const shots = await lookAt(manifest.screenshots ?? [], 'the screenshot');
  shots.forEach(({ image: shot, size, wrong }) => {
    if (wrong !== undefined) warnings.push(wrong);
    if (size === undefined || size.width === Infinity) return;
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
  });

  const inside = (address: string, what: string): void => {
    if (!new URL(address, root).href.startsWith(scope.href)) {
      warnings.push(`${what} opens ${address}, outside \`scope\`, and is left out`);
    }
  };
  const shortcuts = await Promise.all(
    (manifest.shortcuts ?? []).map(async ({ name, url, icons: images }) => ({
      name,
      url,
      looked: await lookAt(images ?? [], 'the shortcut icon'),
    })),
  );
  shortcuts.forEach(({ name, url, looked }) => {
    inside(url, `the shortcut "${name}"`);
    warnings.push(...looked.flatMap(({ wrong }) => wrong ?? []));
  });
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
  (manifest.file_handlers ?? []).forEach(({ action, accept }) => {
    inside(action, '`file_handlers`');
    const wrong = Object.values(accept)
      .flat()
      .filter((ending) => !ending.startsWith('.'));
    warnings.push(
      ...wrong.map(
        (ending) => `\`file_handlers\` has the file ending '${ending}'. Write '.${ending}'`,
      ),
    );
  });
  (manifest.protocol_handlers ?? []).forEach(({ protocol, url }) => {
    inside(url, '`protocol_handlers`');
    if (!SCHEMES.test(protocol)) {
      warnings.push(`the protocol '${protocol}' is not allowed. Call it 'web+${protocol}'`);
    }
    if (!url.includes('%s')) {
      warnings.push(`the protocol '${protocol}' has no %s in \`url\`, where the address goes`);
    }
  });
  if (errors.length > 0)
    throw new Error(
      `okeru: the app cannot be installed\n${errors.map((line) => `  - ${line}`).join('\n')}`,
    );
  return warnings;
}
