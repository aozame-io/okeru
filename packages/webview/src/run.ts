/** Runs a program of the system, and gives what it said. */
import { spawn } from 'node:child_process';

export async function run(program: string, ...args: readonly string[]): Promise<string> {
  const child = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const said: string[] = [];
  [child.stdout, child.stderr].forEach((stream) => {
    stream.setEncoding('utf8').on('data', (text: string) => {
      said.push(text);
    });
  });
  const { promise, resolve, reject } = Promise.withResolvers<number | null>();
  child.once('error', reject).once('close', resolve);
  const code = await promise;
  const text = said.join('').trim();
  if (code !== 0) throw new Error(`${program} failed (${String(code)}):\n${text}`);
  return text;
}
