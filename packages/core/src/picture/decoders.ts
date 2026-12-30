/**
 * Reads the kinds of pictures that Node cannot read by itself. The decoders are WebAssembly, so that there is nothing to install and
 * every computer draws the same. Each is loaded when a picture needs it.
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { brotliDecompress } from 'node:zlib';

import decodeAvif from '@jsquash/avif/codec/dec/avif_dec.js';
import avifFile from '@jsquash/avif/codec/dec/avif_dec.wasm' with { type: 'file' };
import decodeJpeg from '@jsquash/jpeg/codec/dec/mozjpeg_dec.js';
import jpegFile from '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm' with { type: 'file' };
import decodeWebp from '@jsquash/webp/codec/dec/webp_dec.js';
import webpFile from '@jsquash/webp/codec/dec/webp_dec.wasm' with { type: 'file' };
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import svgFile from '@resvg/resvg-wasm/index_bg.wasm' with { type: 'file' };
import { GifReader } from 'omggif';

import { type Picture, readPng } from './png';

const unpack = promisify(brotliDecompress);
const isWasm = (bytes: Uint8Array): boolean => bytes[0] === 0 && bytes[1] === 0x61;

/** They lie beside the code, and are compressed in what is published (`build/pictureDecoders.ts`). */
async function compiled(file: string): Promise<WebAssembly.Module> {
  const bytes = await readFile(resolve(import.meta.dirname, file));
  return WebAssembly.compile(new Uint8Array(isWasm(bytes) ? bytes : await unpack(bytes)));
}

type Dots = { width: number; height: number; data: ArrayLike<number> & ArrayBufferView };
type Decoder = { decode: (bytes: Uint8Array, how?: number | boolean) => Dots | null };
async function started(factory: unknown, file: string): Promise<Decoder> {
  const module = await compiled(file);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the types of jSquash need others that it does not bring along
  return (factory as (options: object) => Promise<Decoder>)({
    noInitialRun: true,
    instantiateWasm(imports: WebAssembly.Imports, done: (made: WebAssembly.Instance) => void) {
      const made = new WebAssembly.Instance(module, imports);
      done(made);
      return made.exports;
    },
    // A picture that is broken ends the decoder, and not the build. It is said once, by whoever asked
    printErr: () => undefined,
    quit: () => {
      throw new Error('it cannot be decoded');
    },
  });
}

/** A decoder is not used again after a picture that it may have broken off at, so each picture gets its own. */
async function decoded(
  factory: unknown,
  file: string,
  bytes: Uint8Array,
  ...how: readonly [] | readonly [number | boolean]
): Promise<Picture> {
  let dots: Dots | null;
  try {
    const decoder = await started(factory, file);
    dots = decoder.decode(new Uint8Array(bytes), ...how);
  } catch (error) {
    throw new Error('it is broken, or of a kind that cannot be decoded', { cause: error });
  }
  if (dots === null) throw new Error('it is broken or animated');
  const { width, height, data } = dots;
  return { width, height, dots: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
}

export const readWebp = (bytes: Uint8Array): Promise<Picture> =>
  decoded(decodeWebp, webpFile, bytes);
/** With 8 bits for each number. */
export const readAvif = (bytes: Uint8Array): Promise<Picture> =>
  decoded(decodeAvif, avifFile, bytes, 8);
/** Turned the way the camera was held. */
export const readJpeg = (bytes: Uint8Array): Promise<Picture> =>
  decoded(decodeJpeg, jpegFile, bytes, true);

/** The first picture, where it moves. */
export function readGif(bytes: Uint8Array): Picture {
  const gif = new GifReader(Buffer.from(bytes));
  const { width, height } = gif;
  const dots = new Uint8Array(width * height * 4);
  gif.decodeAndBlitFrameRGBA(0, dots);
  return { width, height, dots };
}

let ready: Promise<void> | undefined;
const startSvg = async (): Promise<void> => initWasm(await compiled(svgFile));
/** Draws at any size, by the longer side. */
export async function svgAt(bytes: Uint8Array): Promise<(size: number) => Picture> {
  // It can be started only once
  ready ??= startSvg();
  await ready;
  const text = new TextDecoder().decode(bytes);
  const { width, height } = new Resvg(text);
  const mode = width >= height ? 'width' : 'height';
  return (size) => {
    const drawn = new Resvg(text, { fitTo: { mode, value: size } }).render();
    // Its own dots are already mixed with the clear ground, and those of a PNG are not
    return readPng(drawn.asPng());
  };
}
