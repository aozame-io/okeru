/** Makes every icon an installed app needs out of one picture. */
import { createHash } from 'node:crypto';

import type { Manifest } from '../app/manifest';
import { type FilePath, filePath } from '../model/names';
import { type Drawing, drawingOf, unfit } from './drawing';
import { writeIco, writePng, type Picture } from './png';

type Icon = NonNullable<Manifest['icons']>[number];

/** iOS asks for this name also where a page does not link it, and browsers for the other. */
export const TOUCH_ICON = filePath('apple-touch-icon.png');
export const FAVICON = filePath('favicon.ico');
/** Goes up when the same picture is drawn in another way, since a new name is what makes a phone take a new icon. */
const DRAWING = 1;
/** The names icons are written under, so that those of the build before are found again. */
export const MADE = /^icon-(?:maskable-)?\d+\.[\da-f]{8}\.png$/u;

/* oxlint-disable no-restricted-syntax -- every dot of a picture passes through these, often millions, and a call for each is slow */
/** How far the drawing reaches from the middle, where 1 is the edge: to its corners, and to its sides. */
export function reach({ width, dots }: Picture): { round: number; square: number; clear: boolean } {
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
 * Puts the picture in the middle of a full sheet. Around it is `ground`, and without one the picture's own edge goes on,
 * so that a picture that fills its square still does.
 */
export function plate(
  small: Picture,
  [width, height]: readonly [number, number],
  ground: readonly number[] | undefined,
): Picture {
  const inner = small.width;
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
export function colourOf(text: string | undefined): number[] | undefined {
  const digits = /^#(?:([\da-f]{3})|([\da-f]{6}))$/iu.exec(text ?? '');
  const all = digits?.[2] ?? digits?.[1]?.replaceAll(/./gu, '$&$&');
  return all === undefined
    ? undefined
    : [0, 2, 4].map((at) => Number.parseInt(all.slice(at, at + 2), 16));
}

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

export type Icons = {
  icons: Icon[];
  /** What draws each file. A picture is only drawn when it is asked for. */
  files: Map<FilePath, () => Uint8Array>;
  /** The screens iOS shows while the app opens, and when it picks each. */
  screens: { path: FilePath; media: string }[];
  drawing: Drawing;
};

/** A new picture gives new names. They come from what goes in, since the same dots are compressed differently by another version of Node. */
const nameOf = (name: string, how: string, source: Uint8Array): FilePath => {
  const id = createHash('sha256')
    .update(`${String(DRAWING)} ${name} ${how} `)
    .update(source)
    .digest('hex')
    .slice(0, 8);
  return filePath(`${name}.${id}.png`);
};
/** Whether an icon with this name was made of what is in this file. */
export const isMadeOf = (name: string, source: Uint8Array): boolean =>
  [192, 512].some((size) => name === String(nameOf(`icon-${String(size)}`, '', source)));

export async function makeIcons(
  path: string,
  { root, background, splash }: { root: string; background?: string; splash?: { dark?: string } },
): Promise<Icons> {
  const drawing = await drawingOf(path, root);
  const wrong = unfit(drawing);
  if (wrong !== undefined) {
    throw new Error(`okeru: the icons cannot be made of ${path}, which ${wrong}`);
  }
  const { source, whole, colours, at: small } = drawing;
  const { round, square, clear } = reach(whole);
  if (round === 0) throw new Error(`okeru: the picture for the icons, ${path}, is empty`);

  const behind = colourOf(background);
  const white = [255, 255, 255];
  const ground = clear ? (behind ?? white) : undefined;
  // Android may cut away all but a circle 80% as wide. What is drawn on a clear ground is known, and is kept whole
  const kept = clear ? Math.min(1, 0.8 / round) : 0.8;
  // iOS cuts only the corners, and shows clear parts black
  const touch = clear ? Math.min(1, 0.8 / square) : 1;
  const save = (made: Picture): Uint8Array => writePng(made, colours);
  const files: Icons['files'] = new Map();
  const icons: Icon[] = [];
  const add = (name: string, size: number, how: string, draw: () => Picture): Icon => {
    const src = nameOf(name, how, source);
    files.set(src, () => save(draw()));
    return { src, sizes: `${String(size)}x${String(size)}`, type: 'image/png' };
  };
  icons.push(...[192, 512].map((size) => add(`icon-${String(size)}`, size, '', () => small(size))));
  const maskable = add('icon-maskable-512', 512, String(ground), () =>
    plate(small(Math.round(512 * kept)), [512, 512], ground),
  );
  icons.push({ ...maskable, purpose: 'maskable' });
  files.set(TOUCH_ICON, () => save(plate(small(Math.round(180 * touch)), [180, 180], ground)));
  files.set(FAVICON, () => writeIco(save(small(48)), 48));

  const screens: Icons['screens'] = [];
  if (splash !== undefined) {
    const dark = colourOf(splash.dark);
    if (splash.dark !== undefined && dark === undefined) {
      throw new Error(`okeru: write splash.dark as #rrggbb, not ${splash.dark}`);
    }
    const looks = [
      {
        name: '',
        colour: behind ?? (clear ? white : [...whole.dots.subarray(0, 3)]),
        media: dark === undefined ? '' : ' and (prefers-color-scheme: light)',
      },
      ...(dark === undefined
        ? []
        : [{ name: 'dark-', colour: dark, media: ' and (prefers-color-scheme: dark)' }]),
    ];
    looks.forEach(({ name, colour, media }) => {
      SCREENS.forEach(([width, height, ratio]) => {
        const points = `(device-width: ${String(width / ratio)}px) and (device-height: ${String(height / ratio)}px) and (-webkit-device-pixel-ratio: ${String(ratio)})`;
        // A phone opens its apps upright. A tablet, and a phone as wide as one, may lie on its side
        const sides =
          width / ratio > 600 ? (['portrait', 'landscape'] as const) : (['portrait'] as const);
        sides.forEach((side) => {
          const sheet =
            side === 'portrait' ? ([width, height] as const) : ([height, width] as const);
          const file = filePath(`apple-splash-${name}${sheet.join('x')}.png`);
          files.set(file, () => save(plate(small(128 * ratio), sheet, colour)));
          screens.push({ path: file, media: `${points} and (orientation: ${side})${media}` });
        });
      });
    });
  }
  return { icons, files, screens, drawing };
}
