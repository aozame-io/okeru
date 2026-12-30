import { writePng } from '../src/picture/png';

/** A square of one colour, with nothing at its edge when `clear`. */
export function square(size: number, clear = false): Uint8Array {
  const dots = new Uint8Array(size * size * 4).map((_, at) => {
    const x = Math.floor(at / 4) % size;
    const y = Math.floor(at / 4 / size);
    const isEdge = Math.min(x, y, size - 1 - x, size - 1 - y) < size / 4;
    return at % 4 === 3 && clear && isEdge ? 0 : ([200, 30, 30, 255][at % 4] ?? 0);
  });
  return writePng({ width: size, height: size, dots });
}
