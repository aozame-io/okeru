/** Runs the tools of Apple and Android. */
import { spawn } from 'node:child_process';

import { usualEnv } from '../../core/src/rust/cargo';

type How = { cwd?: string; env?: Readonly<Record<string, string>>; quiet?: boolean };
/** Runs a tool, and gives what it said when it is `quiet`. Otherwise the person sees it. */
export async function run(
  [tool, ...rest]: readonly [string, ...string[]],
  { cwd, env = {}, quiet = true }: How = {},
): Promise<string> {
  const parts: Buffer[] = [];
  const child = spawn(tool, rest, {
    ...(cwd === undefined ? {} : { cwd }),
    env: { ...usualEnv(), ...env },
    stdio: ['ignore', quiet ? 'pipe' : 'inherit', quiet ? 'pipe' : 'inherit'],
    // Windows starts a .bat only with a shell. Nothing that others wrote goes in there
    shell: tool.endsWith('.bat'),
  });
  [child.stdout, child.stderr].forEach((stream) => {
    stream?.on('data', (part: Buffer) => {
      parts.push(part);
    });
  });
  const { promise, resolve: end, reject } = Promise.withResolvers<number | null>();
  child.once('error', reject).once('close', end);
  const code = await promise;
  const text = Buffer.concat(parts).toString('utf8');
  if (code !== 0) throw new Error(`${tool} did not do it${text === '' ? '' : `:\n${text.trim()}`}`);
  return text;
}
