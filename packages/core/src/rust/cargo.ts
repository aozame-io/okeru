/** Builds what whoever makes the app has written in Rust, with the `cargo` that is there. */
import { spawn } from 'node:child_process';
import { realpath, stat } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';

import { readJson } from '../model/read';
import { Made } from '../model/rust';

/** What certificates and keys are kept in on a server. Only the program that signs gets them, each by its name. */
const SECRET = /^OKERU_(?:APPLE|WINDOWS|UPDATE|PUSH)_/iu;
/** For a program that is run. */
export const usualEnv = (): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(process.env).filter(([name]) => !SECRET.test(name)));

/** Whether the path is a folder with a crate in it. */
export const isCrate = async (path: string): Promise<boolean> => {
  const found = await stat(join(path, 'Cargo.toml')).catch(() => undefined);
  return found?.isFile() === true;
};

/** Runs a tool of Rust in a folder. What it says of mistakes is shown at once, and is in the error, too. */
export async function tool(name: string, args: readonly string[], folder: string): Promise<string> {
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

type Crates = {
  /** All that it is made of. */
  all: readonly Made[];
  /** What came out of the crate itself. */
  own: readonly Made[];
  /** Where the crates are that whoever makes the app may write in: this one, and those it takes by a path. */
  folders: readonly string[];
};
export async function cargo(folder: string, ...how: readonly string[]): Promise<Crates> {
  const out = await tool(
    'cargo',
    ['build', '--message-format=json-render-diagnostics', ...how],
    folder,
  );
  const all = out.split('\n').flatMap((line) => readJson(Made, line) ?? []);
  const manifest = await realpath(join(folder, 'Cargo.toml'));
  const are = await Promise.all(
    all.map(async ({ manifest_path: path }) => (await realpath(path)) === manifest),
  );
  const local = all
    .filter(({ package_id: id }) => id.startsWith('path+'))
    .map(({ manifest_path: path }) => dirname(path))
    .filter((path) => !path.split(sep).includes('node_modules'));
  return {
    all,
    own: all.filter((_, at) => are[at] === true),
    folders: [...new Set([folder, ...local])],
  };
}

/** Builds the program of the crate in this folder, and gives where it lies. */
export async function builtProgram(
  folder: string,
  isDev: boolean,
): Promise<{ program: string; folders: readonly string[] }> {
  const { all, folders } = await cargo(folder, ...(isDev ? [] : ['--release']));
  const programs = all.flatMap(({ executable, target }) =>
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
  return { program, folders };
}
