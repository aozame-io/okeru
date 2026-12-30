/** Reads `okeru.config.ts` or `okeru.config.toml`. Each package looks only at its own part, so that a mistake in one does not stop the other. */
import { readFile, stat } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { optionsIn } from './model/options';
import { Table } from './model/others';
import { checked, type Checked } from './model/read';
import type { FinishOptions } from './options';

const NAMES = ['ts', 'mts', 'js', 'mjs', 'toml'].map((ending) => `okeru.config.${ending}`);
const PARTS = ['pwa', 'webview', 'mobile'] as const;

type Changed = { name: string; at: number };
async function namesIn(folder: string): Promise<Changed[]> {
  const found = await Promise.all(
    NAMES.map(async (name) => {
      const file = await stat(join(folder, name)).catch(() => undefined);
      return file?.isFile() === true ? [{ name, at: file.mtimeMs }] : [];
    }),
  );
  return found.flat();
}

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const unread = (name: string, error: unknown): Error =>
  new Error(`${name} cannot be read: ${reasonOf(error)}`, { cause: error });

async function written(folder: string, file: Changed): Promise<unknown> {
  if (!file.name.endsWith('.toml')) return exported(folder, file);
  try {
    const text = await readFile(join(folder, file.name), 'utf8');
    // Only who has such a file waits for it
    const { parse } = await import('smol-toml');
    // Some editors put a mark in front that TOML does not allow
    return parse(text.replace(/^\uFEFF/u, ''));
  } catch (error) {
    throw unread(file.name, error);
  }
}

async function exported(folder: string, { name, at }: Changed): Promise<unknown> {
  // Vite and Nuxt read it again in the same process after it was changed
  const address = `${pathToFileURL(resolve(folder, name)).href}?${String(at)}`;
  let all: { default?: unknown };
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every module can be asked for its default
    all = (await import(address)) as { default?: unknown };
  } catch (error) {
    const old =
      error instanceof Error &&
      'code' in error &&
      error.code === 'ERR_UNKNOWN_FILE_EXTENSION' &&
      name.endsWith('ts');
    if (!old) throw unread(name, error);
    throw new Error(
      `this version of Node cannot read ${name}. Take Node 22.18 or later, or call the file okeru.config.mjs and leave out the types`,
      { cause: error },
    );
  }
  if (all.default === undefined) {
    throw new Error(`${name} has no default export. Write: export default defineConfig({ … })`);
  }
  return all.default;
}

export type Read<Value> = { path: string; value: Value };

/** One part of the file in this folder, and `undefined` where there is none. No other folder is looked at. */
export async function configIn<Value>(
  folder: string,
  part: (typeof PARTS)[number],
  check: (value: unknown) => Checked<Value>,
  tell: (note: string) => void,
): Promise<Read<Value> | undefined> {
  const [file, other] = await namesIn(folder);
  if (file === undefined) return undefined;
  if (other !== undefined) {
    throw new Error(`there are both ${file.name} and ${other.name}. Keep one of them`);
  }
  const all = checked(Table, await written(folder, file));
  if ('wrong' in all) throw new Error(`${file.name}: ${all.wrong}`);
  Object.keys(all.value)
    .filter((name) => !PARTS.some((known) => known === name))
    .forEach((name) => {
      tell(
        `${file.name}: \`${name}\` does nothing here. Write it into \`pwa\`, \`webview\` or \`mobile\``,
      );
    });
  const own = Object.entries(all.value).find(([name]) => name === part)?.[1];
  if (own === undefined) return undefined;
  const found = checked(Table, own);
  const right = 'wrong' in found ? found : check(found.value);
  if ('wrong' in right) throw new Error(`${file.name}, in \`${part}\`: ${right.wrong}`);
  return { path: resolve(folder, file.name), value: right.value };
}

/** A file beside the app that nobody reads, since the command runs in another folder: in a monorepo, for example. */
export async function passedOver(app: string): Promise<string | undefined> {
  const here = process.cwd();
  const above = (path: string): string[] => {
    const parent = dirname(path);
    return parent === path || /^(?:\.\.(?:[/\\]|$))*$/u.test(relative(here, parent))
      ? []
      : [parent, ...above(parent)];
  };
  const found = await Promise.all(
    above(resolve(app)).map(async (folder) => {
      const names = await namesIn(folder);
      return names.map(({ name }) => relative(here, join(folder, name)));
    }),
  );
  const [first] = found.flat();
  return first === undefined
    ? undefined
    : `${first} is not read, since only the folder that the command runs in is looked at. Run it in the folder of the app`;
}

type Said<Options> = { [Name in keyof Options]?: Exclude<Options[Name], undefined> };
/** Those that were said. One that is `undefined` was not. */
export const said = <Options extends object>(options: Options): Said<Options> => {
  const all = Object.entries(options).filter(([, value]) => value !== undefined);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only what was not said is left out
  return Object.fromEntries(all) as Said<Options>;
};

const tell = (note: string): void => {
  console.warn(`okeru: ${note}`);
};

/** What the file says to `@okeru/pwa`. Its paths are counted from the folder that it is in. */
export async function pwaConfigIn(folder: string): Promise<Read<FinishOptions> | undefined> {
  let read: Read<FinishOptions> | undefined;
  try {
    read = await configIn(folder, 'pwa', optionsIn, tell);
  } catch (error) {
    throw new Error(`okeru: ${reasonOf(error)}`, { cause: error });
  }
  if (read === undefined) return undefined;
  const { root, icon, addToWorker, also, ...rest } = said(read.value);
  const from = (path: string): string => resolve(folder, path);
  return {
    path: read.path,
    value: {
      ...rest,
      ...(root === undefined ? {} : { root: from(root) }),
      ...(icon === undefined ? {} : { icon: resolve(from(root ?? '.'), icon) }),
      ...(addToWorker === undefined ? {} : { addToWorker: from(addToWorker) }),
      ...(also === undefined
        ? {}
        : {
            also: Object.fromEntries(
              Object.entries(also).map(([address, other]) => [address, from(other)]),
            ),
          }),
    },
  };
}
