/** A command that signs one file, with `{file}` where it goes. */
import { ran } from '../../../core/src/ran';
import { FILE } from '../about';

export async function signWith(command: readonly string[], file: string): Promise<void> {
  // A dollar in the path is only a dollar
  const [program = '', ...args] = command.map((part) => part.replaceAll(FILE, () => file));
  const { code, out, error } = await ran(program, args);
  if (code !== 0)
    throw new Error(`${file} was not signed. ${program} said (${String(code)}):\n${out}\n${error}`);
}

/** The same as a program of its own, which NSIS runs with the path of the file. */
export const signerOf = (
  command: readonly string[],
): string => `import { spawnSync } from 'node:child_process';
const [program, ...args] = ${JSON.stringify(command)}.map((part) =>
  part.replaceAll(${JSON.stringify(FILE)}, () => process.argv[2]),
);
const { status, error } = spawnSync(program, args, { stdio: 'inherit' });
if (error) console.error(error.message);
process.exitCode = status ?? 1;
`;
