/** The icons that the systems want, all made of one picture. */
import { reach, plate } from '../../core/src/picture/icons';
import { readPng, writePng, type Picture } from '../../core/src/picture/png';
import { shrink } from '../../core/src/picture/shrink';

const WHITE = [255, 255, 255];
/** What Apple wants of the one picture that all sizes are made of. */
const APPLE = 1024;
/** Android has 108 points, of which it shows 72, for its sharpest screens. */
const ANDROID = 432;
const SHOWN = 72 / 108;

/** What is wrong with it is said with `name`, the path it has. */
export function pictureOf(bytes: Uint8Array, name: string): Picture {
  let picture: Picture;
  try {
    picture = readPng(bytes);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(`the icon cannot be made of ${name}: ${why}`, { cause: error });
  }
  return squareOne(picture, name);
}

export function squareOne(picture: Picture, name: string): Picture {
  const { width, height } = picture;
  if (width !== height)
    throw new Error(
      `the icon cannot be made of ${name}, which is ${String(width)}x${String(height)}. It has to be square`,
    );
  if (reach(picture).round === 0) throw new Error(`the picture for the icon, ${name}, is empty`);
  return picture;
}

/** Draws the picture on a full sheet, of which `part` is the picture. A picture that fills its square goes on to the edge. */
function sheet(
  picture: Picture,
  size: number,
  part: number,
  background: readonly number[],
): Uint8Array {
  const inner = shrink(picture, Math.max(1, Math.round(size * part)));
  const ground = reach(picture).clear ? background : undefined;
  return writePng(plate(inner, [size, size], ground));
}

/** iOS cuts only the corners. The App Store refuses a picture with clear parts. */
export function appleIcon(picture: Picture, background: readonly number[] = WHITE): Uint8Array {
  const { square, clear } = reach(picture);
  return sheet(picture, APPLE, clear ? Math.min(1, 0.8 / square) : 1, background);
}

/** Android may cut away all but a circle, 80% as wide as what it shows. What is drawn on a clear ground is known, and is kept whole. */
export function androidIcon(picture: Picture, background: readonly number[] = WHITE): Uint8Array {
  const { round, clear } = reach(picture);
  return sheet(picture, ANDROID, SHOWN * (clear ? Math.min(1, 0.8 / round) : 0.8), background);
}

/** Whether what is drawn on it has to be dark. */
export const isLight = ([red = 0, green = 0, blue = 0]: readonly number[]): boolean =>
  red * 0.299 + green * 0.587 + blue * 0.114 > 140;
