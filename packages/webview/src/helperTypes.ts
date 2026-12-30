/**
 * The module `@okeru/helper`, by which the page calls the functions of a helper in Rust: the helper itself says which there are and what
 * they take (`rust/src/function.rs`). It lies in `node_modules` of the app, so nothing is written among what the maker has written.
 */
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { array, object, type InferOutput, tuple } from 'valibot';

import { readJson } from '../../core/src/model/read';
import { text } from '../../core/src/model/text';
import { ran } from '../../core/src/ran';
import { builtProgram, isCrate } from '../../core/src/rust/cargo';
import { type Changed, written } from '../../core/src/rust/written';
import { webviewConfigIn } from './configFile';
import { Line } from './fits';
import { speaks } from './helper';

/** The name of a function or of what it takes, as the crate has made it out of the one in Rust. */
const Name = text('ScriptName', { min: 1, max: 1000 });
/** TypeScript. */
const Code = text('ScriptCode', { min: 1, max: 1_000_000 });
const Told = object({
  name: Name,
  docs: text('ScriptDocs', { min: 0, max: 1_000_000 }),
  takes: array(tuple([Name, Code])),
  gives: Code,
});
const Everything = object({
  functions: array(Told),
  asked: array(Told),
  types: array(Code),
  wrong: array(text('Mistake', { min: 1, max: 10_000 })),
  rust: array(Line),
});
type Told = InferOutput<typeof Told>;
type Everything = InferOutput<typeof Everything>;

export const MODULE = '@okeru/helper';
/** Names that a module cannot give, or that a function cannot take. */
const TAKEN = new Set(
  'await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield arguments eval'.split(
    ' ',
  ),
);

/** Those of the browser that stand in the types. */
const KINDS = new Set(['Array', 'FileSystemHandle', 'Promise', 'ReadableStream', 'Uint8Array']);

const onOf = (name: string): string => `on${name.charAt(0).toUpperCase()}${name.slice(1)}`;
const docsOf = (docs: string): string =>
  docs === ''
    ? ''
    : `/**\n${docs
        .replaceAll('*/', String.raw`*\/`)
        .split('\n')
        .map((line) => ` * ${line}`.trimEnd())
        .join('\n')}\n */\n`;
/** What Rust gives as `()`, a function in TypeScript gives as nothing. */
const givenBy = (gives: string): string => (gives === 'null' ? 'void' : gives);
const takesOf = ({ takes }: Told): string[] =>
  takes.map(
    ([name, kind]) => `${TAKEN.has(name) || name === 'options' ? `${name}_` : name}: ${kind}`,
  );

/** Whether there is a stream in it, also in the types that it is made of. */
function hasStream(kind: string, types: readonly string[], seen = new Set<string>()): boolean {
  if (kind.includes('ReadableStream')) return true;
  return [...new Set(kind.match(/[\w$]+/gu))].some((name) => {
    const type = types.find((one) => /^export type ([\w$]+)/u.exec(one)?.[1] === name);
    if (type === undefined || seen.has(name)) return false;
    seen.add(name);
    return hasStream(type, types, seen);
  });
}

const HEAD =
  '// Written by okeru-webview from the functions of the helper. It is written anew each time\n';
/** The module, and its types. */
function moduleOf({ functions, asked, types }: Everything): { js: string; dts: string } {
  const js = [
    "import { call as $call, on as $on } from '@okeru/webview/helper';",
    ...functions.map(({ name, takes }) => {
      const values = takes.map((_, at) => `v${String(at)}`);
      return `export const ${name} = (${[...values, 'options'].join(', ')}) => $call('${name}', [${values.join(', ')}], options);`;
    }),
    ...asked.map(({ name, takes, gives }) => {
      // A stream can be read once
      const hearsAll = gives === 'null' && !takes.some(([, kind]) => hasStream(kind, types));
      return `export const ${onOf(name)} = (handler) => $on('${name}', handler, ${String(hearsAll)});`;
    }),
  ];
  const dts = [
    "import type { CallOptions as $CallOptions } from '@okeru/webview/helper';",
    ...types.map((one) => (one.endsWith(';') ? one : `${one};`)),
    ...functions.map(
      (one) =>
        `${docsOf(one.docs)}export declare function ${one.name}(${[...takesOf(one), 'options?: $CallOptions'].join(', ')}): Promise<${givenBy(one.gives)}>;`,
    ),
    ...asked.map((one) => {
      const gives = givenBy(one.gives);
      return `${docsOf(one.docs)}export declare function ${onOf(one.name)}(handler: (${takesOf(one).join(', ')}) => ${gives} | Promise<${gives}>): () => void;`;
    }),
    // Without it, an app without any function would have no module
    'export {};',
  ];
  return { js: `${HEAD}${js.join('\n')}\n`, dts: `${HEAD}${dts.join('\n')}\n` };
}

/** The module for what a helper in Rust says of itself. */
export function moduleFrom(said: string): { js: string; dts: string; rust: readonly Line[] } {
  const told = readJson(Everything, said);
  if (told === undefined)
    throw new Error(
      'the helper does not say which functions it has. Its `main` calls only `okeru::run()`',
    );
  const names = [
    ...told.functions.map(({ name }) => name),
    ...told.asked.map(({ name }) => onOf(name)),
  ];
  const wrong = [
    ...told.wrong,
    ...names
      .filter((name) => TAKEN.has(name) || !/^[\p{ID_Start}_]/u.test(name))
      .map((name) => `TypeScript cannot have a function that is called ${name}`),
    ...told.types
      .flatMap((one) => /^export type (\w+)/u.exec(one)?.[1] ?? [])
      .filter((name) => KINDS.has(name))
      .map((name) => `TypeScript has a ${name} already. Call the type something else`),
    ...names
      .filter((name, at) => names.indexOf(name) !== at)
      .map((name) => `there are two functions ${name} for the page`),
  ];
  if (wrong.length > 0)
    throw new Error(`the helper cannot be called: ${[...new Set(wrong)].join('; ')}`);
  return { ...moduleOf(told), rust: told.rust };
}

type Prepared = {
  program: string;
  /** Where the crates are that it is made of. */
  folders: readonly string[];
  isKnown: boolean;
  /** How its functions are written, for the Rust of the page. */
  rust: readonly Line[];
} & Changed;
/** Builds the helper when it is a crate, and writes the module for the app in this folder. Gives the program that was built. */
export async function prepared(
  path: string,
  folder: string,
  isDev: boolean,
): Promise<Prepared | undefined> {
  if (!(await isCrate(path))) return undefined;
  const { program, folders } = await builtProgram(path, isDev);
  // One without the crate `okeru` answers lines, and the page calls it by callHelper()
  const isKnown = speaks(await readFile(program)) === 'frames';
  const module = isKnown
    ? await writeModule(program, folder)
    : { isChanged: false, hasOtherTypes: false, rust: [] };
  return { program, folders, isKnown, ...module };
}

/** What `helper` in the terminal does, for the app in the folder that it runs in. Gives what to say. */
export async function helperCommand(said: string | undefined): Promise<string> {
  const { helper } = await webviewConfigIn('.');
  const path = said ?? helper;
  if (path === undefined)
    throw new Error('say which folder the helper is in, or as `helper` in okeru.config.ts');
  if ((await prepared(resolve(path), resolve('.'), false)) === undefined)
    throw new Error(`there is no crate in ${path}: a Cargo.toml is missing`);
  return `${MODULE} is ready to import`;
}

/** Writes the module for the app in this folder. Gives what has changed. */
async function writeModule(
  program: string,
  folder: string,
): Promise<Pick<Prepared, keyof Changed | 'rust'>> {
  const { code, out, error } = await ran(program, [], { env: { OKERU_TELL_TYPES: '1' } });
  if (code !== 0) throw new Error(`the helper does not run (${String(code)}):\n${error}`);
  const { js, dts, rust } = moduleFrom(out);
  const at = join(folder, 'node_modules', ...MODULE.split('/'));
  const files = {
    'package.json': `${JSON.stringify({
      name: MODULE,
      version: '0.0.0',
      private: true,
      type: 'module',
      sideEffects: false,
      exports: { '.': { types: './index.d.ts', default: './index.js' } },
    })}\n`,
    'index.js': js,
    'index.d.ts': dts,
  };
  return { ...(await written(at, files)), rust };
}
