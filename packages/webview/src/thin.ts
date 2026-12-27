/** Programs of a Mac that run on both kinds of processors: a program for each, one behind the other. */

/** What a Mac can have, by the number that such a file has for it. */
const NUMBERS = { arm64: 0x01_00_00_0c, x64: 0x01_00_00_07 };
export type Cpu = keyof typeof NUMBERS;
export const CPUS = Object.keys(NUMBERS);
export const isCpu = (name: string): name is Cpu => name in NUMBERS;

const BOTH = 0xca_fe_ba_be;
/** Before the first one: the mark and how many there are. For each: the processor, its kind, the place, the length, and how it is laid. */
const HEAD = 8;
const ENTRY = 20;

/** Only the part for `cpu`. It is a whole program, and lies in the file as `lipo` put it there. */
export function thin(program: Uint8Array, cpu: Cpu): Uint8Array {
  const { buffer, byteOffset, byteLength } = program;
  const view = new DataView(buffer, byteOffset, byteLength);
  if (view.getUint32(0) !== BOTH) throw new Error('the window is not one for both kinds of Macs');
  const entries = Array.from({ length: view.getUint32(4) }, (_, at) => HEAD + at * ENTRY);
  const entry = entries.find((at) => view.getUint32(at) === NUMBERS[cpu]);
  if (entry === undefined) throw new Error(`the window has no part for ${cpu}`);
  const from = view.getUint32(entry + 8);
  return program.subarray(from, from + view.getUint32(entry + 12));
}
