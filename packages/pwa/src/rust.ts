/** Builds what whoever makes the app has written in Rust, with the `cargo` that is there. */
import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';

import { array, literal, nullable, object, optional } from 'valibot';

import { DiskPath } from './model/names';
import { readJson } from './model/read';
import { text } from './model/text';

/** What certificates and keys are kept in on a server. Only the program that signs gets them, each by its name. */
const SECRET = /^OKERU_(?:APPLE|WINDOWS|UPDATE|PUSH)_/iu;
/** For a program that is run. */
export const usualEnv = (): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(process.env).filter(([name]) => !SECRET.test(name)));

/** What cargo says of each thing that it has made. */
const Made = object({
  reason: literal('compiler-artifact'),
  manifest_path: DiskPath,
  executable: optional(nullable(DiskPath)),
  target: object({ kind: array(text('CrateKind', { min: 1, max: 100 })) }),
});

/** Whether the path is a folder with a crate in it. */
export const isCrate = async (path: string): Promise<boolean> => {
  const found = await stat(join(path, 'Cargo.toml')).catch(() => undefined);
  return found?.isFile() === true;
};

/** Runs a tool of Rust. What it says of mistakes is shown at once, and is in the error, too. */
async function tool(name: string, args: readonly string[], folder: string): Promise<string> {
  const child = spawn(name, args, {
    cwd: folder,
    // Whatever it builds may run code of its own
    env: usualEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const [out, said]: [string[], string[]] = [[], []];
  child.stdout.setEncoding('utf8').on('data', (more: string) => {
    out.push(more);
  });
  child.stderr.setEncoding('utf8').on('data', (more: string) => {
    said.push(more);
    process.stderr.write(more);
  });
  const { promise, resolve, reject } = Promise.withResolvers<number | null>();
  child
    .once('error', (error: NodeJS.ErrnoException) => {
      reject(
        error.code === 'ENOENT'
          ? new Error(
              `${folder} is written in Rust, and there is no ${name} here. Install Rust first: https://rustup.rs`,
              { cause: error },
            )
          : error,
      );
    })
    .once('close', resolve);
  if ((await promise) !== 0) throw new Error(`${folder} was not built:\n${said.join('').trim()}`);
  return out.join('');
}

/** Builds the program of the crate in this folder, and gives where it lies. */
export async function builtProgram(folder: string, isDev: boolean): Promise<string> {
  const how = isDev ? [] : ['--release'];
  const out = await tool(
    'cargo',
    ['build', '--message-format=json-render-diagnostics', ...how],
    folder,
  );
  const programs = out
    .split('\n')
    .flatMap((line) => readJson(Made, line) ?? [])
    .flatMap(({ executable, target }) =>
      typeof executable === 'string' && target.kind.some((kind) => kind === 'bin')
        ? [executable]
        : [],
    );
  const [program, ...more] = new Set(programs);
  if (program === undefined)
    throw new Error(
      `the crate in ${folder} makes no program. It needs a src/main.rs with \`fn main() { okeru::run() }\``,
    );
  if (more.length > 0)
    throw new Error(
      `the crate in ${folder} makes several programs, and an app has one helper: ${[program, ...more].join(', ')}`,
    );
  return program;
}
