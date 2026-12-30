/** Tells the kinds of pictures apart by what is in them, since a name can be wrong, and finds what their colours mean. */
import { deflateSync } from 'node:zlib';

import { type Colours, isPng } from '../png';

export type Kind = 'svg' | 'png' | 'webp' | 'avif' | 'gif' | 'jpeg';
/** As they are written in what is said. */
export const READABLE = 'SVG, PNG, WebP, AVIF, JPEG or GIF';
/** The endings of the pictures that are looked for. Of two that are as large, the first one has lost the least. */
export const ENDINGS = ['svg', 'png', 'webp', 'avif', 'gif', 'jpg', 'jpeg'] as const;

const textAt = (bytes: Uint8Array, from: number, to: number): string =>
  String.fromCodePoint(...bytes.subarray(from, to));

export function kindOf(bytes: Uint8Array): Kind | undefined {
  if (isPng(bytes)) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg';
  if (textAt(bytes, 0, 4) === 'RIFF' && textAt(bytes, 8, 12) === 'WEBP') return 'webp';
  if (textAt(bytes, 0, 4) === 'GIF8') return 'gif';
  if (textAt(bytes, 4, 8) === 'ftyp') {
    // What it is comes first, and then all that it can be read as
    const brands = textAt(bytes, 8, 40);
    return /avi[fs]/u.test(brands) ? 'avif' : undefined;
  }
  return /<svg[\s>/]/u.test(new TextDecoder().decode(bytes)) ? 'svg' : undefined;
}

/** A comment, or the start of a part that is not drawn here as a browser draws it. */
const PARTS = /<!--[\s\S]*?(?:-->|$)|<(?:\w+:)?(text|foreignObject|image)(?=[\s/>])([^>]*)/gu;
/** Why an SVG would not be drawn as a browser draws it, since what is left out is not said otherwise. */
export function missingIn(svg: Uint8Array): string | undefined {
  const parts = Array.from(
    new TextDecoder().decode(svg).matchAll(PARTS),
    ([, name, attributes = '']) => ({ name, attributes }),
  );
  if (parts.some(({ name }) => name === 'text')) {
    return 'has text in it, which looks different on every computer. Turn the text into paths ("Create outlines", "Object to Path")';
  }
  // Illustrator puts its own data into one that nobody else reads
  const isHtml = ({ name, attributes }: (typeof parts)[number]): boolean =>
    name === 'foreignObject' && !attributes.includes('requiredExtensions');
  if (parts.some(isHtml)) return 'has HTML in it (foreignObject), which only a browser draws';
  const isElsewhere = ({ name, attributes }: (typeof parts)[number]): boolean =>
    name === 'image' && /href\s*=\s*["'](?!\s*data:)/u.test(attributes);
  return parts.some(isElsewhere)
    ? 'shows a picture from another file. Put that picture into the SVG'
    : undefined;
}

/** The parts of a JPEG by their markers, up to where the dots start. */
function jpegParts(bytes: Uint8Array): { marker: number; data: Uint8Array }[] {
  const parts: { marker: number; data: Uint8Array }[] = [];
  // oxlint-disable-next-line no-restricted-syntax -- each part says where the next one starts
  for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xff;) {
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xda) break;
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    if (length < 2) break;
    parts.push({ marker, data: bytes.subarray(at + 4, at + 2 + length) });
    at += 2 + length;
  }
  return parts;
}

/** Made for printing, with four inks. */
export const isCmyk = (jpeg: Uint8Array): boolean =>
  jpegParts(jpeg).some(
    ({ marker, data }) =>
      // The frame, whose markers lie among three others
      marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && data[5] === 4,
  );

const PROFILE = 'ICC_PROFILE\0';
function profileIn(bytes: Uint8Array, kind: Kind): Uint8Array | undefined {
  if (kind === 'jpeg') {
    const parts = jpegParts(bytes)
      .filter(({ marker, data }) => marker === 0xe2 && textAt(data, 0, 12) === PROFILE)
      .toSorted((one, other) => (one.data[12] ?? 0) - (other.data[12] ?? 0));
    return Buffer.concat(parts.map(({ data }) => data.subarray(14)));
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const all = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (kind === 'webp') {
    const at = all.indexOf('ICCP');
    // It is the first part after the one that says what is in the file
    return at === 30 ? bytes.subarray(at + 8, at + 8 + view.getUint32(at + 4, true)) : undefined;
  }
  if (kind === 'avif') {
    const at = Math.max(all.indexOf('colrprof'), all.indexOf('colrrICC'));
    return at < 4 ? undefined : bytes.subarray(at + 8, at - 4 + view.getUint32(at - 4));
  }
  return undefined;
}

/** The profile of the colours, in the form that a PNG has it. */
export function coloursIn(bytes: Uint8Array, kind: Kind): Colours {
  const profile = profileIn(bytes, kind);
  // One for grey or for inks says nothing of the red, green and blue that were read
  if (profile === undefined || textAt(profile, 16, 20) !== 'RGB ') return [];
  // oxlint-disable-next-line node/no-sync -- a build does nothing else meanwhile
  const data = Buffer.concat([Buffer.from('icc\0\0'), deflateSync(profile)]);
  return [{ name: 'iCCP', data }];
}
