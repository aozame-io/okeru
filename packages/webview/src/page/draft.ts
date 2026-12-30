/** A file that is written bit by bit: the pieces go beside it, and take its place in the end (`host/src/files/disk/drafts.rs`). */
import type { Data } from '../filesTypes';
import { ask } from './ask';
import { wholeNumberIn } from './givenDisk';

/** How much is sent at once. Each time costs a little. */
const PIECE = 1024 * 1024;

export const bytesOf = async (data: Data): Promise<Uint8Array<ArrayBuffer>> => {
  if (typeof data === 'string') return new TextEncoder().encode(data);
  // The web view of a Mac gives the window no body that is a Blob
  if (data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
  return ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : new Uint8Array(data);
};

/** What went wrong before is what is told. */
async function quietly(end: () => Promise<unknown>): Promise<void> {
  try {
    await end();
  } catch {
    // It has ended already
  }
}

/** Does this with each piece, one after another. When something goes wrong, whoever sends them is told. */
export async function eachOf(
  pieces: ReadableStream<Data>,
  task: (piece: Uint8Array<ArrayBuffer>) => Promise<void>,
): Promise<void> {
  const reader = pieces.getReader();
  try {
    let next = await reader.read();
    // oxlint-disable-next-line no-restricted-syntax -- 届いた順に書く
    while (!next.done) {
      // oxlint-disable-next-line no-await-in-loop -- 同上
      await task(await bytesOf(next.value));
      // oxlint-disable-next-line no-await-in-loop -- 同上
      next = await reader.read();
    }
  } catch (error) {
    void quietly(() => reader.cancel(error));
    throw error;
  }
}

const step = (what: string, given: object, bytes?: Uint8Array<ArrayBuffer>): Promise<Response> =>
  ask(`diskdraft/${encodeURIComponent(JSON.stringify({ [what]: given }))}`, bytes);

/** Gives when it was written. */
export async function writePieces(
  path: string,
  pieces: ReadableStream<Data>,
  since: number | null,
): Promise<number> {
  // Not begun when another function reads it already
  if (pieces.locked) throw new TypeError('something else reads this stream already');
  const number = await wholeNumberIn(await step('begin', { path }));
  try {
    const add = (bytes: Uint8Array<ArrayBuffer>): Promise<Response> =>
      step('add', { number }, bytes);
    // Small pieces are gathered. Whoever sends them may use the same bytes again, so they are copied
    const room = new Uint8Array(PIECE);
    let size = 0;
    const send = async (): Promise<void> => {
      if (size > 0) await add(room.subarray(0, size));
      size = 0;
    };
    await eachOf(pieces, async (piece) => {
      if (size + piece.byteLength > PIECE) await send();
      if (piece.byteLength > PIECE) await add(piece);
      else {
        room.set(piece, size);
        size += piece.byteLength;
      }
    });
    await send();
    return await wholeNumberIn(await step('finish', { number, since }));
  } catch (error) {
    // It is gone already when the window could not finish it
    await quietly(() => step('drop', { number }));
    throw error;
  }
}
