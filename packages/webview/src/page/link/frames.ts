/** What goes between the page and the helper, as `rust/src/wire.rs` has it. */
import { isText, tableIn, tableOf } from '../../../../core/src/shape';

/** Three numbers of 32 bits: the page, or which one it is, and the lengths of the two parts that follow. */
const FIRST = 12;
/** What goes at once. What is longer is a stream, also where the function gets it whole. */
export const PIECE = 1024 * 1024;
/** How many bytes of a stream may be on their way before the other side has taken them. */
export const ROOM = 8 * PIECE;

export type Bytes = Uint8Array<ArrayBuffer>;
/** What stands in the JSON as `{ [mark]: 0 }`, by its place in the list. */
export type Part =
  | { bytes: number }
  | { long: { stream: number; size: number } }
  | { stream: number }
  | { file: number };
export type Packed = { json: number; mark: string; parts?: Part[] };
export type Head =
  | { kind: 'call'; id: number; name: string; packed: Packed }
  | { kind: 'answer'; id: number; packed: Packed }
  | { kind: 'fail'; id: number; error: string }
  | { kind: 'stop' | 'cancel'; id: number }
  | { kind: 'data'; id: number; packed?: Packed | undefined }
  | { kind: 'end'; id: number; error?: string }
  | { kind: 'taken'; id: number; bytes: number }
  /** Only from the window: what was sent up to this turn gets no answer. */
  | { kind: 'ended'; until: number; why: string };

export const encoder = new TextEncoder();
const decoder = new TextDecoder();
export const textOf = (bytes: Bytes): string => decoder.decode(bytes);
/** Nothing in a value of the page is ever taken for it. */
export const MARK = `okeru-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`;

export const errorOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
export const viewOf = (value: ArrayBuffer | ArrayBufferView): Uint8Array =>
  ArrayBuffer.isView(value)
    ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    : new Uint8Array(value);
export const isBytes = (value: unknown): value is ArrayBuffer | ArrayBufferView =>
  value instanceof ArrayBuffer || ArrayBuffer.isView(value);
export const piecesOf = (bytes: Uint8Array): Uint8Array[] =>
  Array.from({ length: Math.ceil(bytes.byteLength / PIECE) }, (_, at) =>
    bytes.subarray(at * PIECE, (at + 1) * PIECE),
  );
/** A copy, so that whoever gave the bytes may use them again at once. */
export function framed(head: Head, body: readonly Uint8Array[] = []): Bytes {
  const text = encoder.encode(JSON.stringify(head));
  const size = body.reduce((sum, part) => sum + part.byteLength, 0);
  const frame = new Uint8Array(FIRST + text.byteLength + size);
  const lengths = new DataView(frame.buffer);
  lengths.setUint32(4, text.byteLength, true);
  lengths.setUint32(8, size, true);
  let at = FIRST;
  [text, ...body].forEach((part) => {
    frame.set(part, at);
    at += part.byteLength;
  });
  return frame;
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
function partIn(value: unknown): Part[] {
  const { bytes, stream, long } = tableOf(value);
  if (isNumber(bytes)) return [{ bytes }];
  if (isNumber(stream)) return [{ stream }];
  const { stream: id, size } = tableOf(long);
  return isNumber(id) && isNumber(size) ? [{ long: { stream: id, size } }] : [];
}
function packedIn(value: unknown): Packed | undefined {
  const { json, mark, parts = [] } = tableOf(value);
  if (!isNumber(json) || !isText(mark) || !Array.isArray(parts)) return undefined;
  const known = parts.flatMap(partIn);
  return known.length === parts.length ? { json, mark, parts: known } : undefined;
}
/** Nothing for what this side does not know. */
function headIn(text: string): Head | undefined {
  const { kind, id, name, packed: given, error, bytes, until, why } = tableIn(text);
  if (kind === 'ended') return isNumber(until) && isText(why) ? { kind, until, why } : undefined;
  if (!isNumber(id)) return undefined;
  const packed = packedIn(given);
  if (kind === 'call') return isText(name) && packed ? { kind, id, name, packed } : undefined;
  if (kind === 'answer') return packed && { kind, id, packed };
  if (kind === 'data') return packed || given === undefined ? { kind, id, packed } : undefined;
  if (kind === 'fail') return isText(error) ? { kind, id, error } : undefined;
  if (kind === 'end') return isText(error) ? { kind, id, error } : { kind, id };
  if (kind === 'taken') return isNumber(bytes) ? { kind, id, bytes } : undefined;
  return kind === 'cancel' ? { kind, id } : undefined;
}
/** The frames in one answer of the window. */
export function framesIn(all: Bytes): { head: Head | undefined; body: Bytes }[] {
  const lengths = new DataView(all.buffer);
  const frames: { head: Head | undefined; body: Bytes }[] = [];
  let at = 0;
  // oxlint-disable-next-line no-restricted-syntax -- 1つの答えに、長さの違うフレームがいくつも入っている
  while (at < all.byteLength) {
    const from = at + FIRST;
    const to = from + lengths.getUint32(at + 4, true);
    at = to + lengths.getUint32(at + 8, true);
    frames.push({ head: headIn(textOf(all.subarray(from, to))), body: all.subarray(to, at) });
  }
  return frames;
}
