/** What comes from the helper: values, and the streams in them. */
import { tableOf, valueIn } from '../../../../core/src/shape';
import { Arriving } from './flow';
import { type Bytes, type Head, isBytes, type Packed, ROOM, textOf } from './frames';
import { quietly } from './sending';

/** Streams in a value that nobody takes. */
export function cancelAll(value: unknown): void {
  // Each byte would be looked at
  if (isBytes(value)) return;
  if (value instanceof ReadableStream) void quietly(value.cancel());
  else if (typeof value === 'object' && value !== null) Object.values(value).forEach(cancelAll);
}

/** The same, of one that is not there yet. */
export async function letGo(value: Promise<unknown>): Promise<void> {
  try {
    cancelAll(await value);
  } catch {
    // Nothing has come
  }
}

type Stop = (why: unknown) => void;
/** What ends the streams in a value before their end. It does not keep them, so that one that nobody reads is still let go of. */
const stops = new WeakMap<object, Stop[]>();
export const stopsOf = (value: unknown): readonly Stop[] =>
  typeof value === 'object' && value !== null ? (stops.get(value) ?? []) : [];

/** `for await`, where the web view does not have it. */
async function* piecesOf(this: ReadableStream): AsyncGenerator {
  const reader = this.getReader();
  try {
    let next = await reader.read();
    // oxlint-disable-next-line no-restricted-syntax -- 届いたものを順に渡す
    while (!next.done) {
      yield next.value;
      // oxlint-disable-next-line no-await-in-loop -- 同上
      next = await reader.read();
    }
  } finally {
    await quietly(reader.cancel());
    reader.releaseLock();
  }
}

export class Receiving {
  readonly #comes = new Map<number, Arriving>();
  readonly #say: (head: Head) => void;
  /** A stream that nobody can read any more would keep the helper waiting. */
  readonly #unread = new FinalizationRegistry<number>((id) => {
    this.#cancel(id);
  });
  constructor(say: (head: Head) => void) {
    this.#say = say;
  }
  data(id: number, packed: Packed | undefined, body: Bytes): void {
    const stream = this.#comes.get(id);
    if (packed === undefined) {
      stream?.push(new Uint8Array(body), body.byteLength);
      return;
    }
    // In the order in which they came, although one with long bytes in it takes its time
    const value = this.unpack(packed, body);
    if (stream === undefined) void letGo(value);
    else {
      // Whoever reads it hears of it
      void quietly(value);
      stream.push(value, body.byteLength);
    }
  }
  end(id: number, error?: string): void {
    this.#comes.get(id)?.end(error === undefined ? undefined : new Error(error));
    this.#comes.delete(id);
  }
  lose(why: Error): void {
    this.#comes.forEach((arriving) => {
      arriving.end(why);
    });
    this.#comes.clear();
  }
  #cancel(id: number): void {
    if (this.#comes.delete(id)) this.#say({ kind: 'cancel', id });
  }
  #took(id: number): (bytes: number) => void {
    let sum = 0;
    return (bytes) => {
      sum += bytes;
      // Not for each bit
      if (sum < ROOM / 4 || !this.#comes.has(id)) return;
      this.#say({ kind: 'taken', id, bytes: sum });
      sum = 0;
    };
  }
  #incoming(id: number): Arriving {
    const arriving = new Arriving();
    this.#comes.set(id, arriving);
    return arriving;
  }
  #readable(id: number, own: Stop[]): ReadableStream {
    const arriving = this.#incoming(id);
    const took = this.#took(id);
    const pull = async (into: ReadableStreamDefaultController<unknown>): Promise<void> => {
      const next = await arriving.next();
      if (next === undefined) {
        this.#unread.unregister(arriving);
        into.close();
        return;
      }
      took(next.size);
      into.enqueue(await next.value);
    };
    // Not the stream: a web view may let go of that while something still reads it. What gives the pieces stays until then
    this.#unread.register(pull, id, arriving);
    const cancel = (): void => {
      this.#unread.unregister(arriving);
      this.#cancel(id);
    };
    // Nothing is asked for before somebody reads
    const stream = new ReadableStream({ pull, cancel }, { highWaterMark: 0 });
    own.push((why) => {
      arriving.stop(why instanceof Error ? why : new Error(String(why)));
      cancel();
    });
    if (!(Symbol.asyncIterator in stream))
      Object.defineProperty(stream, Symbol.asyncIterator, { value: piecesOf });
    return stream;
  }
  async #whole(id: number, size: number): Promise<Bytes> {
    const arriving = this.#incoming(id);
    const took = this.#took(id);
    const all = new Uint8Array(size);
    let at = 0;
    let piece = await arriving.next();
    // oxlint-disable-next-line no-restricted-syntax -- 続きを順に置く
    while (piece !== undefined) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 値の流れではなく、バイト列の続きだけが来る
      all.set(piece.value as Bytes, at);
      at += piece.size;
      took(piece.size);
      // oxlint-disable-next-line no-await-in-loop -- 同上
      piece = await arriving.next();
    }
    if (at !== size) throw new Error('the helper has not sent all of it');
    return all;
  }
  /** The streams are known at once, before anything of them comes. */
  async unpack({ json, mark, parts = [] }: Packed, body: Bytes): Promise<unknown> {
    let at = json;
    const own: Stop[] = [];
    const came = parts.map((part): unknown => {
      if ('stream' in part) return this.#readable(part.stream, own);
      if ('long' in part) return this.#whole(part.long.stream, part.long.size);
      if ('file' in part) throw new TypeError('the page takes no path');
      at += part.bytes;
      return new Uint8Array(body.subarray(at - part.bytes, at));
    });
    // Some of them are there at once
    const values = came.length === 0 ? came : await Promise.all(came);
    const value = valueIn(
      textOf(body.subarray(0, json)),
      came.length === 0
        ? undefined
        : (_, one: unknown) =>
            tableOf(one)[mark] === undefined ? one : values[Number(tableOf(one)[mark])],
    );
    if (own.length > 0 && typeof value === 'object' && value !== null) stops.set(value, own);
    return value;
  }
}
