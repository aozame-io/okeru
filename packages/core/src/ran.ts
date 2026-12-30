/** Runs a program, and gives what it said. */
import { spawn } from 'node:child_process';

import { usualEnv } from './rust/cargo';

export type Ran = { code: number | null; out: string; error: string };
type Given = {
  /** Written to the program. What is secret goes here or into `env`: everyone on the computer can see the arguments. */
  input?: string;
  env?: Readonly<Record<string, string>>;
  cwd?: string;
};

function read(stream: NodeJS.ReadableStream): string[] {
  const said: string[] = [];
  stream.setEncoding('utf8').on('data', (text: string) => {
    said.push(text);
  });
  return said;
}

/** It does not throw for a program that failed, but for one that is not there. */
export async function ran(
  program: string,
  args: readonly string[],
  { input = '', env = {}, cwd }: Given = {},
): Promise<Ran> {
  const child = spawn(program, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...usualEnv(), ...env },
    cwd,
  });
  const [out, error] = [read(child.stdout), read(child.stderr)];
  // One that ends without reading is no mistake
  child.stdin.on('error', () => undefined).end(input);
  const { promise, resolve, reject } = Promise.withResolvers<number | null>();
  child.once('error', reject).once('close', resolve);
  const code = await promise;
  return { code, out: out.join('').trim(), error: error.join('').trim() };
}
