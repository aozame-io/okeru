/** Makes a picture smaller. */
import type { Picture } from './png';

/** Shrinks to `size` by `size`: a new dot is the mean of the part it covers, where clear dots count for less. */
export function shrink(picture: Picture, size: number): Picture {
  const across = narrow(picture.dots, picture.width, picture.height, size);
  return { width: size, height: size, dots: solid(narrow(across, picture.height, size, size)) };
}

/* oxlint-disable no-restricted-syntax -- every dot of a picture passes through these, often millions, and a call for each is slow */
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
/* oxlint-enable no-restricted-syntax */
