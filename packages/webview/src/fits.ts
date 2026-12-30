/**
 * The Rust of the page calls the helper, and the other way round, without TypeScript in between. Each side has the functions of the other
 * as somebody has written them there, so the build looks whether both say the same (`rust/macros/src/told.rs`).
 */
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { array, type InferOutput, literal, object, variant } from 'valibot';

import { wasmConfigIn } from '../../core/src/configFile';
import { readJson } from '../../core/src/model/read';
import { text } from '../../core/src/model/text';
import { MODULES } from '../../core/src/rust/wasm';

/** One function or type in Rust, as JSON. */
export const Line = text('RustLine', { min: 2, max: 1_000_000 });
export type Line = InferOutput<typeof Line>;
const Name = text('RustName', { min: 1, max: 1000 });
const Code = text('RustCode', { min: 1, max: 1_000_000 });
const shape = { name: Name, takes: array(Code), gives: Code };
const One = variant('is', [
  object({ is: literal('function'), ...shape }),
  /** It is on the other side. */
  object({ is: literal('asked'), ...shape }),
  object({ is: literal('value'), name: Name, text: Code }),
]);
type One = InferOutput<typeof One>;
type Shape = Exclude<One, { is: 'value' }>;

const all = (lines: readonly string[]): One[] =>
  lines.map((line) => {
    const one = readJson(One, line);
    if (one === undefined) throw new Error(`this was made with another version of okeru: ${line}`);
    return one;
  });
/** As somebody would write it. */
const nice = (code: string): string =>
  code.replaceAll(/(?<=[^\p{ID_Continue}]) | (?=[^\p{ID_Continue}])/gu, '').replaceAll(',', ', ');
const written = ({ name, takes, gives }: Shape): string =>
  `${name}(${takes.map(nice).join(', ')}) -> ${nice(gives)}`;

const valuesOf = (side: readonly One[], name: string): string[] =>
  side.flatMap((one) => (one.is === 'value' && one.name === name ? [one.text] : []));
/** What is not the same. `from` is the folder of the crate for the page. */
export function mistakes(
  helper: readonly string[],
  page: readonly string[],
  from: string,
): string[] {
  const [there, here] = [all(helper), all(page)];
  /** The types in it that both sides have written, and those in them. */
  const unlike = (code: string, seen: Set<string>): string[] =>
    (code.match(/[\p{ID_Start}_]\p{ID_Continue}*/gu) ?? []).flatMap((name) => {
      if (seen.has(name)) return [];
      seen.add(name);
      const [ours, theirs] = [valuesOf(here, name), valuesOf(there, name)];
      if (ours.length === 0 || theirs.length === 0) return [];
      const same = ours.filter((one) => theirs.includes(one));
      if (same.length === 0)
        return [
          `${name} is not the same type in ${from} and in the helper. Put it into a crate that both use`,
        ];
      return same.flatMap((one) => unlike(one, seen));
    });
  const compare = (
    asks: readonly One[],
    has: readonly One[],
    [asker, owner]: [string, string],
  ): string[] =>
    asks.flatMap((ask) => {
      if (ask.is !== 'asked') return [];
      const found = has.find((one) => one.is === 'function' && one.name === ask.name);
      if (found === undefined || found.is === 'value')
        return [`${asker} calls ${written(ask)}, which ${owner} does not have`];
      if (written(found) !== written(ask))
        return [`${asker} calls ${written(ask)}, and ${owner} has ${written(found)}`];
      return unlike([...ask.takes, ask.gives].join(' '), new Set());
    });
  const functions = here.filter((one) => one.is === 'function');
  return [
    ...compare(here, there, [from, 'the helper']),
    // The page may have the others in TypeScript
    ...compare(
      there.filter(({ name }) => functions.some((one) => one.name === name)),
      functions,
      ['the helper', from],
    ),
    ...functions
      .filter(({ name }) => !there.some((one) => one.is === 'asked' && one.name === name))
      .map((one) => `${from} has ${written(one)} for the helper, which does not call it`),
  ];
}

/** What stands beside the code of a WebAssembly file. */
const linesIn = (file: WebAssembly.Module): string[] =>
  WebAssembly.Module.customSections(file, 'okeru').flatMap((section) =>
    new TextDecoder()
      .decode(section)
      .split('\n')
      .filter((line) => line !== ''),
  );
/** Throws when the Rust of the page in this folder does not fit to the helper. */
export async function checkRust(helper: readonly string[], folder: string): Promise<void> {
  const { value: crates = [] } = { ...(await wasmConfigIn(folder)) };
  const wrong = await Promise.all(
    crates.map(async (crate) => {
      const path = join(folder, 'node_modules', MODULES, basename(crate), 'made_bg.wasm');
      const file = await WebAssembly.compile(await readFile(path));
      return mistakes(helper, linesIn(file), basename(crate));
    }),
  );
  const found = [...new Set(wrong.flat())];
  if (found.length > 0)
    throw new Error(`the Rust of the page does not fit to the helper:\n${found.join('\n')}`);
}
