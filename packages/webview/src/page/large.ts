/** A large file, in several parts at once: a web view takes much longer for one answer that is large. */

const PART = 1024 * 1024;
const LANES = 4;
/** What the window reads at once. It says so when there is more. */
const LARGEST = 2 ** 31;

export type Range = { readonly from: number; readonly length: number | null };
const ALL: Range = { from: 0, length: null };
type Read = (range: Range) => Promise<Response>;
type Bytes = Uint8Array<ArrayBuffer>;

const bytesOf = async (answer: Response): Promise<Bytes> =>
  new Uint8Array(await answer.arrayBuffer());

/** Gives the first answer, too, for what its headers say. */
export async function inParts(
  read: Read,
  { from, length }: Range = ALL,
): Promise<{ bytes: Bytes; first: Response }> {
  const most = length ?? Infinity;
  const first = await read({ from, length: Math.min(most, PART) });
  const begin = await bytesOf(first);
  if (begin.byteLength < PART || most === PART) return { bytes: begin, first };

  const whole = async (): Promise<{ bytes: Bytes; first: Response }> => {
    const answer = await read({ from, length });
    return { bytes: await bytesOf(answer), first: answer };
  };
  const { headers } = first;
  const state = headers.get('x-state');
  const size = Math.min(Number(headers.get('x-size')) - from, most);
  // Some files of the system say that they are empty
  if (state === null || !(size >= PART) || size > LARGEST) return whole();

  const bytes = new Uint8Array(size);
  bytes.set(begin);
  let next = PART;
  const others: Response[] = [];
  const isOther = (): boolean => others.length > 0;
  const go = async (): Promise<void> => {
    const at = next;
    if (at >= size || isOther()) return;
    next += PART;
    const wanted = Math.min(PART, size - at);
    const answer = await read({ from: from + at, length: wanted });
    const part = await bytesOf(answer);
    if (answer.headers.get('x-state') !== state || part.byteLength !== wanted) others.push(answer);
    else bytes.set(part, at);
    await go();
  };
  await Promise.all(Array.from({ length: LANES }, go));
  // Somebody has written it meanwhile, and the parts may not belong together
  return isOther() ? whole() : { bytes, first };
}
