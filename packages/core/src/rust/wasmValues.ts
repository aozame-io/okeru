/**
 * WebAssembly takes any number for any other: -1 is 4294967295 for a `u32`, and text is 0. So the JavaScript that wasm-bindgen makes looks
 * at what it is given first, and says what does not fit as the helper of `@okeru/webview` does.
 *
 * The types in Rust are not in that JavaScript. The file from cargo still tells them to wasm-bindgen: each of its functions has another
 * beside it, which gives its types as a list of numbers. How they are written may change with any version of wasm-bindgen. A list that is
 * not understood to its very end is not used, and the maker is told.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { Made } from '../model/rust';

/** In JavaScript, whether `v` is one. */
const NUMBERS: Readonly<Record<string, string>> = {
  I8: '(v << 24) >> 24 === v',
  U8: '(v & 255) === v',
  I16: '(v << 16) >> 16 === v',
  U16: '(v & 65535) === v',
  I32: '(v | 0) === v',
  U32: 'v >>> 0 === v',
  F32: "typeof v === 'number'",
  F64: "typeof v === 'number'",
  // A handle of an enum may be negative
  ENUM: "typeof v === 'number' && Number.isInteger(v)",
};
const LARGE: Readonly<Record<string, string>> = {
  I64: "typeof v === 'bigint' && BigInt.asIntN(64, v) === v",
  U64: "typeof v === 'bigint' && BigInt.asUintN(64, v) === v",
};
const SINGLE: Readonly<Record<string, string>> = {
  ...NUMBERS,
  ...LARGE,
  BOOLEAN: "typeof v === 'boolean'",
  STRING: "typeof v === 'string'",
  CACHED_STRING: "typeof v === 'string'",
  CHAR: "typeof v === 'string' && v.length === (v.codePointAt(0) > 65535 ? 2 : 1)",
};
const NAMES: Readonly<Record<string, string>> = {
  ENUM: 'an integer',
  BOOLEAN: 'a boolean',
  STRING: 'a string',
  CACHED_STRING: 'a string',
  CHAR: 'a character',
};
const nameOf = (kind: string): string => NAMES[kind] ?? kind.toLowerCase();
const LISTS: Readonly<Record<string, string>> = {
  I8: 'Int8Array',
  U8: 'Uint8Array',
  I16: 'Int16Array',
  U16: 'Uint16Array',
  I32: 'Int32Array',
  U32: 'Uint32Array',
  I64: 'BigInt64Array',
  U64: 'BigUint64Array',
  F32: 'Float32Array',
  F64: 'Float64Array',
};

type Type = { is: string; of?: Type };
/** What stands around another type. */
const AROUND = new Set(
  'REF REFMUT LONGREF SLICE VECTOR OPTIONAL NULLABLE RESULT CLAMPED'.split(' '),
);
/** What stands for itself. */
const ALONE = new Set([...Object.keys(SINGLE), 'I128', 'U128', 'EXTERNREF', 'UNIT', 'NONNULL']);
ALONE.delete('ENUM');

type Found = { type: Type; next: number };
/** Every way to read the type that begins there. Before 0.2.121, the name of a type of the crate stood alone. */
function typesAt(list: readonly number[], at: number, tags: readonly string[]): Found[] {
  const is = tags[list[at] ?? -1] ?? '';
  if (ALONE.has(is)) return [{ type: { is }, next: at + 1 }];
  if (AROUND.has(is))
    return typesAt(list, at + 1, tags).map(({ type, next }) => ({ type: { is, of: type }, next }));
  if (is === 'SEQ_MODE') return typesAt(list, at + 2, tags);
  /** Behind a text, which begins with its length. */
  const behind = (place: number): number => place + 1 + (list[place] ?? Infinity);
  const name = behind(at + 1);
  const ends: Readonly<Record<string, number[]>> = {
    NAMED_EXTERNREF: [name],
    RUST_STRUCT: [name, behind(name)],
    ENUM: [name + 1, behind(name + 1) + 1],
    STRING_ENUM: [name + 1, behind(name + 1) + 1],
  };
  return (ends[is] ?? [])
    .filter((next) => next <= list.length)
    .map((next) => ({ type: { is }, next }));
}
/** What a function takes. Nothing where the list is not one of a function, or not understood to its end. */
function takenBy(list: readonly number[], tags: readonly string[]): Type[] | undefined {
  const [is, , count] = list;
  if (tags[is ?? -1] !== 'FUNCTION' || count === undefined) return undefined;
  // What it gives comes twice: as it is, and as it is in a promise
  const read = (at: number, types: Type[]): Type[][] => {
    if (types.length === count + 2) return at === list.length ? [types] : [];
    return typesAt(list, at, tags).flatMap(({ type, next }) => read(next, [...types, type]));
  };
  const [all, ...others] = read(3, []);
  return others.length === 0 ? all?.slice(0, count) : undefined;
}

/** The numbers by which types are told, in this version. */
async function tagsOf(all: readonly Made[]): Promise<string[]> {
  const from = (name: string, file: string): string[] =>
    all
      .filter(({ target }) => target.name === name)
      .map(({ manifest_path: path }) => join(dirname(path), 'src', file));
  const files = [...from('wasm_bindgen_shared', 'tys.rs'), ...from('wasm_bindgen', 'describe.rs')];
  const texts = await Promise.all(files.map((file) => readFile(file, 'utf8').catch(() => '')));
  const lists = texts.flatMap((text) => /^tys! \{([\sA-Z\d_]+)\}/mu.exec(text)?.[1] ?? []);
  return lists[0]?.trim().split(/\s+/u) ?? [];
}

const TELLS = '__wbindgen_describe_';
/** What each function that tells its types says, by its name. */
async function toldBy(path: string): Promise<ReadonlyMap<string, number[]>> {
  const module = await WebAssembly.compile(await readFile(path));
  let list: number[] = [];
  const stub = (name: string) => (one: number) => {
    if (name === '__wbindgen_describe') list.push(one);
    return 0;
  };
  const wanted = Object.groupBy(WebAssembly.Module.imports(module), (one) => one.module);
  const imports = Object.fromEntries(
    Object.entries(wanted).map(([from, all = []]) => [
      from,
      Object.fromEntries(all.map(({ name }) => [name, stub(name)])),
    ]),
  );
  const { exports } = await WebAssembly.instantiate(module, imports);
  return new Map(
    Object.entries(exports).flatMap(([name, tell]) => {
      // Those of the browser are called by the crate, and not by the page
      if (!name.startsWith(TELLS) || typeof tell !== 'function') return [];
      if (/^__wbg_(?!get_)/u.test(name.slice(TELLS.length))) return [];
      list = [];
      Reflect.apply(tell, undefined, []);
      return [[name.slice(TELLS.length).replace(/_[\da-f]{16}$/u, ''), list]];
    }),
  );
}

/** A line of JavaScript that throws when the value does not fit. Nothing where anything does, or where the class itself is looked at. */
function lookAt(name: string, type: Type, called = name): string {
  if (type.is === 'OPTIONAL' || type.is === 'NULLABLE') {
    const line = type.of === undefined ? '' : lookAt(name, type.of, called);
    return line === '' ? '' : `if (${name} != null) { ${line} }`;
  }
  const { is, of } = type;
  if (is === 'SLICE' || is === 'VECTOR') {
    const inner = of?.is === 'CLAMPED' ? of.of : of;
    const fits = SINGLE[inner?.is ?? ''];
    if (inner === undefined || fits === undefined) return '';
    const list = LISTS[inner.is] ?? '';
    const look = `$list(${name}, '${called}', '${list}', '${nameOf(inner.is)}', (v) => !(${fits}));`;
    // All that is in such a one fits
    return list === '' ? look : `if (!(${name} instanceof ${list})) ${look}`;
  }
  if (AROUND.has(is)) return of === undefined ? '' : lookAt(name, of, called);
  const fits = SINGLE[is];
  if (fits === undefined) return '';
  return `if (!(${fits.replaceAll(/\bv\b/gu, name)})) $wrong(${name}, '${called}', '${nameOf(is)}');`;
}

const HELP = `
/** From okeru: what is given is looked at before Rust gets it. */
function $wrong(value, name, wanted) {
  const is =
    typeof value === 'string' ? \`string \${JSON.stringify(value)}\`
    : typeof value === 'boolean' ? \`boolean \\\`\${value}\\\`\`
    : typeof value === 'bigint' || Number.isInteger(value) ? \`integer \\\`\${value}\\\`\`
    : typeof value === 'number' ? \`floating point \\\`\${value}\\\`\`
    : value == null ? 'null'
    : Array.isArray(value) ? 'sequence'
    : typeof value;
  const what = (typeof value === 'bigint' || Number.isInteger(value)) && /^[iu]\\d/.test(wanted) ? 'value' : 'type';
  throw new Error(\`\\\`\${name}\\\` does not fit: invalid \${what}: \${is}, expected \${wanted}\`);
}
function $list(value, name, kind, wanted, isWrong) {
  if (Array.isArray(value)) {
    const at = value.findIndex(isWrong);
    if (at >= 0) $wrong(value[at], \`\${name}[\${at}]\`, wanted);
    return;
  }
  const is = Object.prototype.toString.call(value).slice(8, -1);
  if (kind === '' || (is !== kind && !(kind === 'Uint8Array' && is === 'Uint8ClampedArray')))
    $wrong(value, name, kind === '' ? 'an array' : \`a \${kind}\`);
}
`;
/** Where a function or a method begins in what wasm-bindgen has made. One in a namespace is exported further below. */
const FUNCTION =
  /^(?:(?:export )?function (?<own>\w+)| {4}(?:static |async |set )*(?<method>\w+))\((?<takes>[\w, $.]+)\) \{$/gmu;
/** What is not written by the maker of the crate, and gets nothing from the page. */
const OWN = /^(?:__|wasm_bindgen_)/u;

/** The JavaScript that looks at the values, and the names of the functions that do not. */
export async function withChecks(
  js: string,
  /** What cargo has made. */
  file: string,
  all: readonly Made[],
): Promise<{ js: string; without: string[] }> {
  const heads = [...js.matchAll(FUNCTION)];
  if (heads.length === 0) return { js, without: [] };
  const tags = await tagsOf(all);
  const told = await toldBy(file).catch(() => new Map<string, number[]>());
  const without: string[] = [];
  const parts = heads.map((head, at) => {
    const from = head.index + head[0].length;
    const body = js.slice(from, heads[at + 1]?.index);
    const end = body.search(head.groups?.['own'] === undefined ? /^ {4}\}/mu : /^\}/mu);
    const called = [...body.slice(0, end).matchAll(/\bwasm\.(\w+)\(/gu)].map(
      ([, name = '']) => name,
    );
    const field = called.find((name) => name.startsWith('__wbg_set_'));
    const list =
      field === undefined
        ? called.map((name) => told.get(name)).find((one) => one !== undefined)
        : told.get(field.replace('_set_', '_get_'));
    const names = head.groups?.['takes']?.replace('...', '').split(', ') ?? [];
    const types =
      field === undefined || list === undefined
        ? list && takenBy(list, tags)
        : typesAt(list, 0, tags)
            .filter(({ next }) => next === list.length)
            .map(({ type }) => type);
    if (types?.length !== names.length) {
      // Only what comes from Rust is not told of
      if (field !== undefined || called.some((name) => !OWN.test(name)))
        without.push(head.groups?.['own'] ?? head.groups?.['method'] ?? '');
      return head[0] + body;
    }
    const lines = names.map((name, place) => {
      const type = types[place];
      // A field that is set has no name there but that of the function
      return type === undefined
        ? ''
        : lookAt(name, type, field === undefined ? name : head.groups?.['method']);
    });
    return [head[0], ...lines.filter((line) => line !== '')].join('\n    ') + body;
  });
  const looks = js.slice(0, heads[0]?.index) + parts.join('');
  return { js: looks === js ? js : looks + HELP, without };
}
