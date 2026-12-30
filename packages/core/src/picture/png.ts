/** Reads and writes PNG with what Node has, so that icons are made without a dependency. */
/* oxlint-disable node/no-sync -- a build does nothing else meanwhile */
import { crc32, deflateSync, inflateSync } from 'node:zlib';

/** Red, green, blue and alpha of every dot, 8 bits each. */
export type Picture = { width: number; height: number; dots: Uint8Array };
/** The parts of a PNG that say what its colours mean, passed on to what is made of it. */
export type Colours = readonly { name: string; data: Uint8Array }[];

const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
/** Written into every picture made here, so that the next build may write over it, and over nobody else's. */
const MARK = 'Software\0okeru';
const COLOURS = new Set(['cICP', 'iCCP', 'sRGB', 'gAMA', 'cHRM']);
/** How many numbers a dot has, by the colour type. */
const CHANNELS: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
/** Where each of the seven passes of an interlaced picture starts, and its steps: x, y, step x, step y. */
const PASSES: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];
const WHOLE: typeof PASSES = [[0, 0, 1, 1]];

export const isPng = (bytes: Uint8Array): boolean =>
  SIGNATURE.every((byte, at) => bytes[at] === byte);

export const isOurs = (bytes: Uint8Array): boolean => Buffer.from(bytes).includes(MARK);

function chunksOf(bytes: Uint8Array): { name: string; data: Uint8Array }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found: { name: string; data: Uint8Array }[] = [];
  // oxlint-disable-next-line no-restricted-syntax -- each part says where the next one starts
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = view.getUint32(at);
    const name = String.fromCodePoint(...bytes.subarray(at + 4, at + 8));
    found.push({ name, data: bytes.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return found;
}

function paeth(left: number, up: number, corner: number): number {
  const guess = left + up - corner;
  const toLeft = Math.abs(guess - left);
  const toUp = Math.abs(guess - up);
  const toCorner = Math.abs(guess - corner);
  if (toLeft <= toUp && toLeft <= toCorner) return left;
  return toUp <= toCorner ? up : corner;
}

/** What a filter expects a byte to be, from the bytes left of it, above it, and left of that. */
function expected(filter: number, left: number, up: number, corner: number): number {
  if (filter === 1) return left;
  if (filter === 2) return up;
  if (filter === 3) return (left + up) >> 1;
  return filter === 4 ? paeth(left, up, corner) : 0;
}

/* oxlint-disable no-restricted-syntax -- every dot of a picture passes through these, often millions, and a call for each is slow */
/** Takes the filters off `rows` lines of `line` bytes, in place. Each line has its filter in front. */
function unfilter(data: Uint8Array, line: number, rows: number, dot: number): void {
  for (let y = 0; y < rows; y += 1) {
    const start = y * (line + 1) + 1;
    const filter = data[start - 1] ?? 0;
    if (filter > 4) throw new Error('it has an unknown filter');
    for (let x = 0; x < line; x += 1) {
      const at = start + x;
      const left = x < dot ? 0 : (data[at - dot] ?? 0);
      const up = y === 0 ? 0 : (data[at - line - 1] ?? 0);
      const corner = x < dot || y === 0 ? 0 : (data[at - line - 1 - dot] ?? 0);
      data[at] = (data[at] ?? 0) + expected(filter, left, up, corner);
    }
  }
}

/** Throws an error that says what is wrong with the file, to be put after its name. */
export function readPng(bytes: Uint8Array): Picture & { colours: Colours } {
  const chunks = chunksOf(bytes);
  const [head] = chunks;
  if (!isPng(bytes) || head?.name !== 'IHDR' || head.data.length < 13) {
    throw new Error('it is not a PNG');
  }
  const view = new DataView(head.data.buffer, head.data.byteOffset, head.data.byteLength);
  const width = view.getUint32(0);
  const height = view.getUint32(4);
  const depth = view.getUint8(8);
  const type = view.getUint8(9);
  const channels = CHANNELS[type];
  if (channels === undefined || ![1, 2, 4, 8, 16].includes(depth)) {
    throw new Error('it is not a valid PNG');
  }
  const palette = chunks.find(({ name }) => name === 'PLTE')?.data;
  const clear = chunks.find(({ name }) => name === 'tRNS')?.data;
  const data = new Uint8Array(
    inflateSync(
      Buffer.concat(chunks.filter(({ name }) => name === 'IDAT').map((part) => part.data)),
    ),
  );

  const bits = channels * depth;
  const dots = new Uint8Array(width * height * 4);
  const top = 2 ** depth - 1;
  /** One number of a dot, as it is in the file. */
  const number = (line: number, index: number): number => {
    if (depth === 8) return data[line + index] ?? 0;
    if (depth === 16)
      return ((data[line + index * 2] ?? 0) << 8) | (data[line + index * 2 + 1] ?? 0);
    const at = index * depth;
    return ((data[line + (at >> 3)] ?? 0) >> (8 - depth - (at & 7))) & top;
  };
  const key = (index: number): number =>
    ((clear?.[index * 2] ?? 0) << 8) | (clear?.[index * 2 + 1] ?? 0);
  const put = (to: number, line: number, x: number): void => {
    const first = number(line, x * channels);
    if (type === 3) {
      for (let c = 0; c < 3; c += 1) dots[to + c] = palette?.[first * 3 + c] ?? 0;
      dots[to + 3] = clear?.[first] ?? 255;
      return;
    }
    const scale = 255 / top;
    const colours = type === 2 || type === 6 ? 3 : 1;
    let keyed = clear !== undefined && channels === colours;
    for (let c = 0; c < 3; c += 1) {
      const value = colours === 1 ? first : number(line, x * channels + c);
      dots[to + c] = Math.round(value * scale);
      if (keyed && value !== key(colours === 1 ? 0 : c)) keyed = false;
    }
    if (channels > colours) {
      dots[to + 3] = Math.round(number(line, x * channels + colours) * scale);
    } else dots[to + 3] = keyed ? 0 : 255;
  };

  let start = 0;
  const passes = view.getUint8(12) === 1 ? PASSES : WHOLE;
  passes.forEach(([fromX, fromY, stepX, stepY]) => {
    const columns = Math.ceil((width - fromX) / stepX);
    const rows = Math.ceil((height - fromY) / stepY);
    if (columns <= 0 || rows <= 0) return;
    const line = Math.ceil((columns * bits) / 8);
    const size = (line + 1) * rows;
    if (start + size > data.length) throw new Error('it is cut off');
    unfilter(data.subarray(start, start + size), line, rows, Math.max(1, bits >> 3));
    for (let y = 0; y < rows; y += 1) {
      const at = start + y * (line + 1) + 1;
      const row = (fromY + y * stepY) * width;
      for (let x = 0; x < columns; x += 1) {
        put((row + fromX + x * stepX) * 4, at, x);
      }
    }
    start += size;
  });
  // A profile for grey says nothing about the red, green and blue that are written
  const grey = type === 0 || type === 4;
  const colours = chunks.filter(({ name }) => COLOURS.has(name) && !(grey && name === 'iCCP'));
  return { width, height, dots, colours };
}

function chunk(name: string, data: Uint8Array): Uint8Array {
  const body = Buffer.concat([Buffer.from(name), data]);
  const around = Buffer.alloc(8);
  around.writeUInt32BE(data.length, 0);
  around.writeUInt32BE(crc32(body), 4);
  return Buffer.concat([around.subarray(0, 4), body, around.subarray(4)]);
}

/** The lines of a picture, without the alpha where every dot is solid. `same` are the lines equal to the one above. */
type Lines = { data: Uint8Array; line: number; channels: number; same: readonly boolean[] };

function linesOf({ dots, width, height }: Picture): Lines {
  const wide = width * 4;
  const all = Buffer.from(dots.buffer, dots.byteOffset, dots.byteLength);
  // Most of a screen is one colour, and comparing whole lines is far quicker than going through their dots
  const same = Array.from({ length: height }, (_, y) => {
    const at = y * wide;
    return y > 0 && all.compare(all, at - wide, at, at, at + wide) === 0;
  });
  const isClear = (y: number): boolean => {
    for (let at = y * wide + 3; at < (y + 1) * wide; at += 4) if (dots[at] !== 255) return true;
    return false;
  };
  if (same.some((again, y) => !again && isClear(y))) {
    return { data: dots, line: wide, channels: 4, same };
  }
  const line = width * 3;
  const data = new Uint8Array(line * height);
  for (let y = 0; y < height; y += 1) {
    const to = y * line;
    if (same[y] === true) {
      data.copyWithin(to, to - line, to);
      continue;
    }
    const from = y * wide;
    for (let x = 0; x < width; x += 1) {
      data[to + x * 3] = dots[from + x * 4] ?? 0;
      data[to + x * 3 + 1] = dots[from + x * 4 + 1] ?? 0;
      data[to + x * 3 + 2] = dots[from + x * 4 + 2] ?? 0;
    }
  }
  return { data, line, channels: 3, same };
}

/** Lines with one filter on all of them, compressed. */
function packed({ data, line, channels, same }: Lines, filter: 0 | 2 | 4): Uint8Array {
  const out = new Uint8Array((line + 1) * same.length);
  for (let y = 0; y < same.length; y += 1) {
    const from = y * line;
    const to = y * (line + 1) + 1;
    out[to - 1] = filter;
    if (filter === 0 || (filter === 2 && y === 0)) {
      out.set(data.subarray(from, from + line), to);
    } else if (filter === 2) {
      // What is left of a line equal to the one above is nothing
      if (same[y] === true) continue;
      for (let x = 0; x < line; x += 1) {
        out[to + x] = (data[from + x] ?? 0) - (data[from + x - line] ?? 0);
      }
    } else {
      for (let x = 0; x < line; x += 1) {
        const at = from + x;
        const left = x < channels ? 0 : (data[at - channels] ?? 0);
        const up = y === 0 ? 0 : (data[at - line] ?? 0);
        const corner = x < channels || y === 0 ? 0 : (data[at - line - channels] ?? 0);
        out[to + x] = (data[at] ?? 0) - paeth(left, up, corner);
      }
    }
  }
  return deflateSync(out, { level: out.length > 4 * 1024 * 1024 ? 6 : 9 });
}
/* oxlint-enable no-restricted-syntax */

export function writePng(picture: Picture, colours: Colours = []): Uint8Array {
  const { width, height } = picture;
  const lines = linesOf(picture);
  const head = new Uint8Array(13);
  const view = new DataView(head.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  head.set([8, lines.channels === 4 ? 6 : 2], 8);
  // Flat drawings are smallest without a filter, and photos with one. What fills a screen is flat between its lines
  const [body = new Uint8Array()] = (
    width * height > 1024 * 1024 ? ([2] as const) : ([0, 2, 4] as const)
  )
    .map((filter) => packed(lines, filter))
    .toSorted((one, other) => one.length - other.length);
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', head),
    ...colours.map(({ name, data }) => chunk(name, data)),
    chunk('tEXt', Buffer.from(MARK)),
    chunk('IDAT', body),
    chunk('IEND', new Uint8Array()),
  ]);
}

/** An .ico with one PNG in it. */
export function writeIco(png: Uint8Array, size: number): Uint8Array {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(1, 4);
  head.set([size, size], 6);
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(head.length, 18);
  return Buffer.concat([head, png]);
}
