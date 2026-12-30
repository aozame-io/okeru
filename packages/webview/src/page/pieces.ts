/** What is sent, piece by piece. */
export type Bytes = Uint8Array<ArrayBuffer>;
export type Whole = Blob | Bytes;

/** What is sent at once. Less than this goes with the question. */
export const PIECE = 1024 * 1024;
export const sizeOf = (whole: Whole): number =>
  whole instanceof Blob ? whole.size : whole.byteLength;
export const partOf = async (whole: Whole, from: number, to: number): Promise<Bytes> =>
  whole instanceof Blob
    ? new Uint8Array(await whole.slice(from, to).arrayBuffer())
    : whole.subarray(from, to);
export const piecesOf = (whole: Whole): ReadableStream<Bytes> => {
  let at = 0;
  return new ReadableStream({
    async pull(controller) {
      const piece = await partOf(whole, at, at + PIECE);
      at += PIECE;
      controller.enqueue(piece);
      if (at >= sizeOf(whole)) controller.close();
    },
  });
};

export const joined = (line: string, bytes: Bytes): Bytes => {
  const start = new TextEncoder().encode(line);
  const all = new Uint8Array(start.length + bytes.length);
  all.set(start);
  all.set(bytes, start.length);
  return all;
};
/**
 * The web view would keep the memory for a while after nobody needs it, and with it all of a large file. Safari before 17.4 cannot be
 * told, and does keep it.
 */
export function letGo({ buffer }: Bytes): void {
  if ('transfer' in buffer) buffer.transfer(0);
}
