/** Makes every icon an installed app needs out of one picture. */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Manifest } from './manifest';
import { isPng, readPng, writeIco, writePng, type Picture } from './png';

type Icon = NonNullable<Manifest['icons']>[number];

/** iOS asks for this name also where a page does not link it, and browsers for the other. */
export const TOUCH_ICON = 'apple-touch-icon.png';
export const FAVICON = 'favicon.ico';
/** Goes up when the same picture is drawn in another way, since a new name is what makes a phone take a new icon. */
const DRAWING = 1;
/** The names icons are written under, so that those of the build before are found again. */
export const MADE = /^icon-(?:maskable-)?\d+\.[\da-f]{8}\.png$/u;

/** Shrinks to `size` by `size`: a new dot is the mean of the part it covers, where clear dots count for less. */
function shrink(picture: Picture, size: number): Picture {
  const across = narrow(picture.dots, picture.width, picture.height, size);
  return { width: size, height: size, dots: solid(narrow(across, picture.height, size, size)) };
}

/* oxlint-disable no-restricted-syntax -- every dot of a picture passes here, often millions */
/** Shrinks the lines from `width` to `size` and turns the picture on its side, so that twice does both directions. */
function narrow(
  dots: Uint8Array | Float32Array,
  width: number,
  height: number,
  size: number,
): Float32Array {
  const first = dots instanceof Uint8Array;
  const out = new Float32Array(size * height * 4);
  const step = width / size;
  for (let x = 0; x < size; x += 1) {
    const from = x * step;
    const to = from + step;
    for (let at = Math.floor(from); at < Math.min(width, Math.ceil(to)); at += 1) {
      const part = (Math.min(at + 1, to) - Math.max(at, from)) / step;
      for (let y = 0; y < height; y += 1) {
        const source = (y * width + at) * 4;
        const target = (x * height + y) * 4;
        const alpha = dots[source + 3] ?? 0;
        const weight = first ? (part * alpha) / 255 : part;
        for (let c = 0; c < 3; c += 1) {
          out[target + c] = (out[target + c] ?? 0) + (dots[source + c] ?? 0) * weight;
        }
        out[target + 3] = (out[target + 3] ?? 0) + alpha * part;
      }
    }
  }
  return out;
}

function solid(dots: Float32Array): Uint8Array {
  const out = new Uint8Array(dots.length);
  for (let at = 0; at < dots.length; at += 4) {
    const alpha = dots[at + 3] ?? 0;
    out[at + 3] = Math.round(alpha);
    if (out[at + 3] === 0) continue;
    for (let c = 0; c < 3; c += 1) {
      out[at + c] = Math.min(255, Math.round(((dots[at + c] ?? 0) * 255) / alpha));
    }
  }
  return out;
}

/** How far the drawing reaches from the middle, where 1 is the edge: to its corners, and to its sides. */
function reach({ width, dots }: Picture): { round: number; square: number; clear: boolean } {
  const middle = width / 2;
  let round = 0;
  let square = 0;
  let clear = false;
  for (let at = 0; at < dots.length; at += 4) {
    if (dots[at + 3] !== 255) clear = true;
    if ((dots[at + 3] ?? 0) < 8) continue;
    const x = Math.abs(((at / 4) % width) + 0.5 - middle) + 0.5;
    const y = Math.abs(Math.floor(at / 4 / width) + 0.5 - middle) + 0.5;
    round = Math.max(round, Math.hypot(x, y) / middle);
    square = Math.max(square, x / middle, y / middle);
  }
  return { round, square, clear };
}

/**
 * Puts the picture in the middle of a full sheet, `inner` wide. Around it is `ground`, and without one the picture's
 * own edge goes on, so that a picture that fills its square still does.
 */
function plate(
  picture: Picture,
  [width, height]: readonly [number, number],
  inner: number,
  ground: readonly number[] | undefined,
): Picture {
  const small = shrink(picture, inner);
  const left = Math.floor((width - inner) / 2);
  const top = Math.floor((height - inner) / 2);
  const dots = new Uint8Array(width * height * 4);
  // Every line beside the picture is the same, so one is drawn and copied
  const empty = new Uint8Array(width * 4);
  for (let at = 0; at < empty.length; at += 4) empty.set([...(ground ?? [0, 0, 0]), 255], at);
  const inside = (at: number): number => Math.min(inner - 1, Math.max(0, at));
  for (let y = 0; y < height; y += 1) {
    const row = y * width * 4;
    dots.set(empty, row);
    if (ground !== undefined && (y < top || y >= top + inner)) continue;
    const [from, to] = ground === undefined ? [0, width] : [left, left + inner];
    for (let x = from; x < to; x += 1) {
      const source = (inside(y - top) * inner + inside(x - left)) * 4;
      const alpha = ground === undefined ? 1 : (small.dots[source + 3] ?? 0) / 255;
      for (let c = 0; c < 3; c += 1) {
        const under = (ground?.[c] ?? 0) * (1 - alpha);
        dots[row + x * 4 + c] = Math.round((small.dots[source + c] ?? 0) * alpha + under);
      }
    }
  }
  return { width, height, dots };
}
/* oxlint-enable no-restricted-syntax */

/** A colour of the form #rgb or #rrggbb. */
function colourOf(text: string | undefined): number[] | undefined {
  const digits = /^#(?:([\da-f]{3})|([\da-f]{6}))$/iu.exec(text ?? '');
  const all = digits?.[2] ?? digits?.[1]?.replaceAll(/./gu, '$&$&');
  return all === undefined
    ? undefined
    : [0, 2, 4].map((at) => Number.parseInt(all.slice(at, at + 2), 16));
}

type Sharp = (source: Uint8Array) => {
  autoOrient: () => ReturnType<Sharp>;
  resize: (width: number, height: number, options: object) => ReturnType<Sharp>;
  png: () => { toBuffer: () => Promise<Uint8Array> };
};

/** Other kinds of pictures are drawn by sharp, where the app has it. Next.js and Astro bring it along. */
async function drawn(source: Uint8Array, path: string, root: string): Promise<Uint8Array> {
  let sharp: Sharp;
  try {
    const at = createRequire(join(root, 'package.json')).resolve('sharp');
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the part of sharp this uses, so that it is not a dependency
    ({ default: sharp } = (await import(pathToFileURL(at).href)) as { default: Sharp });
  } catch {
    throw new Error(
      `okeru: the icons cannot be made of ${path}, which is not a PNG. Save it as a square PNG of 1024x1024, or install sharp, which reads it`,
    );
  }
  const picture = sharp(source).autoOrient();
  // A drawing has no size of its own
  const sized = path.endsWith('.svg')
    ? picture.resize(1024, 1024, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    : picture;
  return sized.png().toBuffer();
}

async function read(path: string, root: string): Promise<{ source: Uint8Array } & Source> {
  let source: Uint8Array;
  try {
    source = await readFile(path);
  } catch (error) {
    throw new Error(`okeru: the picture for the icons, ${path}, cannot be read`, { cause: error });
  }
  const png = isPng(source) ? source : await drawn(source, path, root);
  let picture: Source;
  try {
    picture = readPng(png);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(`okeru: the icons cannot be made of ${path}: ${why}`, { cause: error });
  }
  const { width, height } = picture;
  if (width !== height || width < 512) {
    throw new Error(
      `okeru: the icons cannot be made of ${path}, which is ${String(width)}x${String(height)}. It has to be square, and 512x512 or more`,
    );
  }
  return { source, ...picture };
}
type Source = ReturnType<typeof readPng>;

/** The screens of iPhones and iPads: width and height in dots, and dots to a point. */
const SCREENS: readonly (readonly [number, number, number])[] = [
  [750, 1334, 2],
  [828, 1792, 2],
  [1125, 2436, 3],
  [1170, 2532, 3],
  [1179, 2556, 3],
  [1206, 2622, 3],
  [1242, 2688, 3],
  [1260, 2736, 3],
  [1284, 2778, 3],
  [1290, 2796, 3],
  [1320, 2868, 3],
  // iPhone Duo, closed and open
  [1398, 2034, 3],
  [1878, 2670, 3],
  [1488, 2266, 2],
  [1536, 2048, 2],
  [1620, 2160, 2],
  [1640, 2360, 2],
  [1668, 2224, 2],
  [1668, 2388, 2],
  [1668, 2420, 2],
  [2048, 2732, 2],
  [2064, 2752, 2],
];

export type Splash = {
  /** The colour behind the icon where the phone is dark, as #rrggbb. */
  dark?: string;
};
export type Icons = {
  icons: Icon[];
  /** What draws each file. A picture is only drawn when it is asked for. */
  files: Map<string, () => Uint8Array>;
  /** The screens iOS shows while the app opens, and when it picks each. */
  screens: { path: string; media: string }[];
};

export async function makeIcons(
  path: string,
  { root, background, splash }: { root: string; background?: string; splash?: Splash },
): Promise<Icons> {
  const { source, ...picture } = await read(path, root);
  const { round, square, clear } = reach(picture);
  if (round === 0) throw new Error(`okeru: the picture for the icons, ${path}, is empty`);

  const behind = colourOf(background);
  const white = [255, 255, 255];
  const ground = clear ? (behind ?? white) : undefined;
  // Android may cut away all but a circle 80% as wide. What is drawn on a clear ground is known, and is kept whole
  const kept = clear ? Math.min(1, 0.8 / round) : 0.8;
  // iOS cuts only the corners, and shows clear parts black
  const touch = clear ? Math.min(1, 0.8 / square) : 1;
  const save = (made: Picture): Uint8Array => writePng(made, picture.colours);
  const files: Icons['files'] = new Map();
  const icons: Icon[] = [];
  const add = (name: string, size: number, how: string, draw: () => Picture): Icon => {
    // Made from what goes in, since the same dots are compressed differently by another version of Node
    const id = createHash('sha256')
      .update(`${String(DRAWING)} ${name} ${how} `)
      .update(source)
      .digest('hex')
      .slice(0, 8);
    const src = `${name}.${id}.png`;
    files.set(src, () => save(draw()));
    return { src, sizes: `${String(size)}x${String(size)}`, type: 'image/png' };
  };
  // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
  for (const size of [192, 512]) {
    icons.push(add(`icon-${String(size)}`, size, '', () => shrink(picture, size)));
  }
  const maskable = add('icon-maskable-512', 512, String(ground), () =>
    plate(picture, [512, 512], Math.round(512 * kept), ground),
  );
  icons.push({ ...maskable, purpose: 'maskable' });
  files.set(TOUCH_ICON, () => save(plate(picture, [180, 180], Math.round(180 * touch), ground)));
  files.set(FAVICON, () => writeIco(save(shrink(picture, 48)), 48));

  const screens: Icons['screens'] = [];
  if (splash !== undefined) {
    const dark = colourOf(splash.dark);
    if (splash.dark !== undefined && dark === undefined) {
      throw new Error(`okeru: write splash.dark as #rrggbb, not ${splash.dark}`);
    }
    const looks = [
      {
        name: '',
        colour: behind ?? (clear ? white : [...picture.dots.subarray(0, 3)]),
        media: dark === undefined ? '' : ' and (prefers-color-scheme: light)',
      },
      ...(dark === undefined
        ? []
        : [{ name: 'dark-', colour: dark, media: ' and (prefers-color-scheme: dark)' }]),
    ];
    // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
    for (const { name, colour, media } of looks) {
      // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
      for (const [width, height, ratio] of SCREENS) {
        const points = `(device-width: ${String(width / ratio)}px) and (device-height: ${String(height / ratio)}px) and (-webkit-device-pixel-ratio: ${String(ratio)})`;
        // A phone opens its apps upright. A tablet, and a phone as wide as one, may lie on its side
        const sides =
          width / ratio > 600 ? (['portrait', 'landscape'] as const) : (['portrait'] as const);
        // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
        for (const side of sides) {
          const sheet =
            side === 'portrait' ? ([width, height] as const) : ([height, width] as const);
          const file = `apple-splash-${name}${sheet.join('x')}.png`;
          files.set(file, () => save(plate(picture, sheet, 128 * ratio, colour)));
          screens.push({ path: file, media: `${points} and (orientation: ${side})${media}` });
        }
      }
    }
  }
  return { icons, files, screens };
}
