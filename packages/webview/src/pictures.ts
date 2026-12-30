/** The icons that each system wants, all made of the largest one that the app has. */
import type { Drawing } from '../../core/src/picture/drawing';
import { readPng, writePng } from '../../core/src/picture/png';
import { shrink } from '../../core/src/picture/shrink';

/** PNG pictures by their width. Only smaller ones are made: a picture that was made larger looks bad. */
export function smallerOnes(
  largest: Uint8Array,
  sizes: readonly number[],
): ReadonlyMap<number, Uint8Array> {
  const picture = readPng(largest);
  const width = Math.min(picture.width, picture.height);
  const fitting = sizes.filter((size) => size <= width);
  // One that is smaller than all of them is better than none
  const made = fitting.length === 0 ? [width] : fitting;
  return new Map(
    made.map((size) => [
      size,
      size === picture.width && size === picture.height
        ? largest
        : writePng(shrink(picture, size), picture.colours),
    ]),
  );
}

/** The same of a picture of any kind, each drawn from the picture itself. */
export const drawnAt = (
  { at, sharpTo, colours }: Drawing,
  sizes: readonly number[],
): ReadonlyMap<number, Uint8Array> =>
  new Map(
    sizes.filter((size) => size <= sharpTo).map((size) => [size, writePng(at(size), colours)]),
  );
