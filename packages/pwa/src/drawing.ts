/** One picture, of any kind, that every icon is drawn from. */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { coloursIn, isCmyk, type Kind, kindOf, missingIn, READABLE } from './drawing/kinds';
import { type Colours, type Picture, readPng } from './png';
import { shrink } from './shrink';

export type Drawing = {
  /** What is in the file. */
  source: Uint8Array;
  /** The picture itself. An SVG has none, and is drawn large. */
  whole: Picture;
  /** Up to this size it is sharp. */
  sharpTo: number;
  colours: Colours;
  /** The square picture of a size. It comes from the file each time, and not from one that was made smaller before. */
  at: (size: number) => Picture;
};

/** The largest that a system asks for. */
const LARGE = 1024;

/** In the middle of a square, with clear dots around it. */
function squared(picture: Picture): Picture {
  const { width, height } = picture;
  if (width === height) return picture;
  const size = Math.max(width, height);
  const dots = new Uint8Array(size * size * 4);
  const left = Math.floor((size - width) / 2);
  const top = Math.floor((size - height) / 2);
  Array.from({ length: height }, (_, y) => y).forEach((y) => {
    const line = picture.dots.subarray(y * width * 4, (y + 1) * width * 4);
    dots.set(line, ((top + y) * size + left) * 4);
  });
  return { width: size, height: size, dots };
}

/** Icons ask for the same size more than once, and drawing one takes long. */
function remembered(draw: (size: number) => Picture): (size: number) => Picture {
  const made = new Map<number, Picture>();
  return (size) => {
    const picture = made.get(size) ?? draw(size);
    made.set(size, picture);
    return picture;
  };
}

const ofDots = (source: Uint8Array, whole: Picture, colours: Colours): Drawing => ({
  source,
  whole,
  sharpTo: Math.min(whole.width, whole.height),
  colours,
  at: remembered((size) => (size === whole.width ? whole : shrink(whole, size))),
});

/* The decoders are loaded only for whom they are needed: most icons are a PNG, which Node reads. */
async function ofSvg(source: Uint8Array): Promise<Drawing> {
  const { svgAt } = await import('./drawing/decoders');
  const draw = await svgAt(source);
  const at = remembered((size) => squared(draw(size)));
  return { source, whole: at(LARGE), sharpTo: Infinity, colours: [], at };
}

async function decoded(source: Uint8Array, kind: Exclude<Kind, 'svg' | 'png'>): Promise<Picture> {
  const { readAvif, readGif, readJpeg, readWebp } = await import('./drawing/decoders');
  return { webp: readWebp, avif: readAvif, jpeg: readJpeg, gif: readGif }[kind](source);
}

type Sharp = (source: Uint8Array) => {
  autoOrient: () => ReturnType<Sharp>;
  resize: (width: number, height: number, options: object) => ReturnType<Sharp>;
  png: () => { toBuffer: () => Promise<Uint8Array> };
};
/** What is not read here may be read by sharp, where the app has it. Next.js and Astro bring it along. */
async function bySharp(source: Uint8Array, isSvg: boolean, root: string): Promise<Drawing> {
  const at = createRequire(join(root, 'package.json')).resolve('sharp');
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the part of sharp this uses, so that it is not a dependency
  const { default: sharp } = (await import(pathToFileURL(at).href)) as { default: Sharp };
  const picture = sharp(source).autoOrient();
  const clear = { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } };
  const sized = isSvg ? picture.resize(LARGE, LARGE, clear) : picture;
  const { colours, ...whole } = readPng(await sized.png().toBuffer());
  return ofDots(source, whole, colours);
}

/** What keeps a picture from being read here, though it is whole. */
function hurdle(source: Uint8Array, kind: Kind | undefined): string | undefined {
  if (kind === undefined) return `is not a picture of a kind that okeru reads (${READABLE})`;
  if (kind === 'svg') return missingIn(source);
  return kind === 'jpeg' && isCmyk(source)
    ? 'has the colours of a print (CMYK). Save it with those of a screen (RGB)'
    : undefined;
}

/** The errors say which picture it is, and what to do about it. */
export async function drawingOf(path: string, root: string): Promise<Drawing> {
  let source: Uint8Array;
  try {
    source = await readFile(path);
  } catch (error) {
    throw new Error(`okeru: the picture for the icons, ${path}, cannot be read`, { cause: error });
  }
  const kind = kindOf(source);
  const why = hurdle(source, kind);
  if (why !== undefined) {
    try {
      return await bySharp(source, kind === 'svg', root);
    } catch (error) {
      throw new Error(`okeru: the icons cannot be made of ${path}, which ${why}`, {
        cause: error,
      });
    }
  }
  try {
    if (kind === undefined || kind === 'svg') return await ofSvg(source);
    if (kind === 'png') {
      const { colours, ...whole } = readPng(source);
      return ofDots(source, whole, colours);
    }
    return ofDots(source, await decoded(source, kind), coloursIn(source, kind));
  } catch (error) {
    const said = error instanceof Error ? error.message : String(error);
    throw new Error(`okeru: the icons cannot be made of ${path}: ${said}`, { cause: error });
  }
}

/** Why icons cannot be made of it, where it is not square or too small. */
export function unfit({ whole: { width, height }, sharpTo }: Drawing): string | undefined {
  return width === height && sharpTo >= 512
    ? undefined
    : `is ${String(width)}x${String(height)}. It has to be square, and 512x512 or more`;
}
