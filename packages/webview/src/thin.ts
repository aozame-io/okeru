/** Programs of a Mac that run on both kinds of processors: a program for each, one behind the other. */
import { CPUS, type Cpu } from './about';

/** What a Mac can have, by the number that such a file has for it. */
const NUMBERS: Readonly<Record<Cpu, number>> = { arm64: 0x01_00_00_0c, x64: 0x01_00_00_07 };

const BOTH = 0xca_fe_ba_be;
/** Of a program for one kind, which has all its numbers the other way round. */
const ONE = 0xfe_ed_fa_cf;
/** Before the first one: the mark and how many there are. For each: the processor, its kind, the place, the length, and how it is laid. */
const HEAD = 8;
const ENTRY = 20;

const viewOf = ({ buffer, byteOffset, byteLength }: Uint8Array): DataView =>
  new DataView(buffer, byteOffset, byteLength);
const entriesOf = (view: DataView): number[] =>
  Array.from({ length: view.getUint32(4) }, (_, at) => HEAD + at * ENTRY);

/** Which Macs the program runs on. None for what is no program for a Mac. */
export function cpusOf(program: Uint8Array): Cpu[] {
  const view = viewOf(program);
  if (program.length < HEAD) return [];
  let numbers: number[] = [];
  if (view.getUint32(0) === BOTH) numbers = entriesOf(view).map((at) => view.getUint32(at));
  else if (view.getUint32(0, true) === ONE) numbers = [view.getUint32(4, true)];
  return CPUS.filter((cpu) => numbers.includes(NUMBERS[cpu]));
}

/** Only the part for `cpu`. It is a whole program, and lies in the file as `lipo` put it there. */
export function thin(program: Uint8Array, cpu: Cpu): Uint8Array {
  const view = viewOf(program);
  if (view.getUint32(0) !== BOTH) throw new Error('the program is not one for both kinds of Macs');
  const entry = entriesOf(view).find((at) => view.getUint32(at) === NUMBERS[cpu]);
  if (entry === undefined) throw new Error(`the program has no part for ${cpu}`);
  const from = view.getUint32(entry + 8);
  return program.subarray(from, from + view.getUint32(entry + 12));
}
