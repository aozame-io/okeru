/** The program of whoever makes the app, which its page may talk to (`host/src/helper.rs`). It is built already, and only looked at here. */
import { readFile } from 'node:fs/promises';

import type { Cpu } from './about';
import { exists } from './model/manifest';
import { tell } from './model/options';
import { cpusOf, thin } from './thin';

const isWindows = process.platform === 'win32';

/** Its bytes, for the Macs that the app is for. */
export async function helperFor(path: string, mac: Cpu | undefined): Promise<Uint8Array> {
  const named = isWindows && !/\.exe$/iu.test(path) ? `${path}.exe` : path;
  if (!(await exists(named))) throw new Error(`there is no helper ${named}. Build it first`);
  const program = await readFile(named);
  if (process.platform !== 'darwin') return program;
  const cpus = cpusOf(program);
  if (cpus.length === 0) throw new Error(`${named} is no program for a Mac`);
  if (mac !== undefined && !cpus.includes(mac))
    throw new Error(`the helper ${named} does not run on ${mac}, and the app is for that`);
  if (mac === undefined && cpus.length === 1)
    tell(
      `the helper runs only on Macs with ${cpus.join(', ')}. Say \`mac\`, or make one for both with lipo`,
    );
  return mac !== undefined && cpus.length > 1 ? thin(program, mac) : program;
}
