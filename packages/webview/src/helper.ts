/** The program of whoever makes the app, which its page may talk to (`host/src/programs/helper.rs`). It is built already, and only looked at here. */
import { readFile } from 'node:fs/promises';

import { exists } from '../../core/src/folder';
import { builtProgram, isCrate } from '../../core/src/rust/cargo';

const isWindows = process.platform === 'win32';

/** What such a file has for Apple silicon. */
const APPLE = 0x01_00_00_0c;
/** The mark of a file with a program for each of several kinds of Macs. */
const SEVERAL = 0xca_fe_ba_be;
/** Of a program for one kind, which has all its numbers the other way round. */
const ONE = 0xfe_ed_fa_cf;
/** Before the first of several: the mark and how many there are. For each: the processor, its kind, the place, the length, and how it is laid. */
const HEAD = 8;
const ENTRY = 20;

/** Whether it is a program that runs on a Mac with Apple silicon. */
export function isForApple(program: Uint8Array): boolean {
  if (program.length < HEAD) return false;
  const view = new DataView(program.buffer, program.byteOffset, program.byteLength);
  if (view.getUint32(0, true) === ONE) return view.getUint32(4, true) === APPLE;
  if (view.getUint32(0) !== SEVERAL) return false;
  // Other files begin with this mark too, and have any number there
  const room = Math.floor((program.length - HEAD) / ENTRY);
  const places = Array.from(
    { length: Math.min(view.getUint32(4), room) },
    (_, at) => HEAD + at * ENTRY,
  );
  return places.some((at) => view.getUint32(at) === APPLE);
}

/** What the crate `okeru` has in its programs (`rust/src/run.rs`), with how it speaks. */
const SPEAKS = /okeru-helper-speaks:([a-z0-9]+);;/u;
const NOW = 'v1';

export type Helper = { readonly program: Uint8Array; readonly speaks: 'lines' | 'frames' };
/** One of another version would not be understood by the window, and that would only show when the page calls it. */
export function speaks(program: Uint8Array): Helper['speaks'] {
  const [, version] = SPEAKS.exec(Buffer.from(program).toString('latin1')) ?? [];
  if (version === undefined) return 'lines';
  if (version !== NOW)
    throw new Error(
      'the helper was built with the crate `okeru` of another version of @okeru/webview. Build it again',
    );
  return 'frames';
}

/** The path of a program, or a folder with a crate, which is built first. */
export async function helperFor(path: string): Promise<Helper> {
  if (await isCrate(path)) {
    const { program } = await builtProgram(path, false);
    return helperFor(program);
  }
  const named = isWindows && !/\.exe$/iu.test(path) ? `${path}.exe` : path;
  if (!(await exists(named))) throw new Error(`there is no helper ${named}. Build it first`);
  const program = await readFile(named);
  if (process.platform === 'darwin' && !isForApple(program))
    throw new Error(`the helper ${named} is no program for Macs with Apple silicon`);
  return { program, speaks: speaks(program) };
}
