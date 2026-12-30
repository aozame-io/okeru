/**
 * What the app has written in Rust for its page: each crate becomes WebAssembly, and the module `@okeru/wasm/<its folder>` with the types.
 * It lies in `node_modules` of the app, so nothing is written among what the maker has written.
 */
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';

import { wasmConfigIn } from '../configFile';
import { read } from '../model/read';
import { CrateVersion, type Made } from '../model/rust';
import { ran } from '../ran';
import { cargo, isCrate, tool } from './cargo';
import { withChecks } from './wasmValues';
import { type Changed, written } from './written';

export const MODULES = '@okeru/wasm';
const TARGET = 'wasm32-unknown-unknown';
type Tell = (note: string) => void;

const isThere = async (path: string): Promise<boolean> =>
  (await stat(path).catch(() => undefined)) !== undefined;

/** What Rust needs to build for the page. Those who have it are not to need a network. */
async function withTarget(folder: string): Promise<void> {
  const about = ['--print', 'target-libdir', '--target', TARGET];
  const { code, out } = await ran('rustc', about, { cwd: folder }).catch(() => ({
    code: 1,
    out: '',
  }));
  if (code !== 0 || !(await isThere(out))) await tool('rustup', ['target', 'add', TARGET], folder);
}

/** The one that the crate was built with. Another version of the program does not understand it. */
function versionOf(all: readonly Made[], folder: string): CrateVersion {
  const id = all.find(({ target }) => target.name === 'wasm_bindgen')?.package_id;
  const version = read(CrateVersion, /[#@]([^#@]+)$/u.exec(id ?? '')?.[1]);
  if (version === undefined)
    throw new Error(
      `the crate in ${folder} does not use wasm-bindgen, by which the page calls it. Add it: cargo add wasm-bindgen`,
    );
  return version;
}

/** The program that makes the JavaScript and the types. The first time it is built, and kept beside the other programs of cargo. */
async function binder(version: CrateVersion, tell: Tell): Promise<string> {
  const name = 'wasm-bindgen';
  const found = await ran(name, ['--version']).catch(() => undefined);
  if (found?.out === `${name} ${version}`) return name;
  const home = resolve(process.env['CARGO_HOME'] ?? join(homedir(), '.cargo'));
  const root = join(home, 'okeru', `${name}-${version}`);
  const path = join(root, 'bin', process.platform === 'win32' ? `${name}.exe` : name);
  if (await isThere(path)) return path;
  tell(`${name} ${version} is built. This takes a few minutes, and only the first time`);
  const how = ['--version', version, '--locked', '--root', root];
  // Not in the folder of the app, whose settings for cargo are for the page
  await tool('cargo', ['install', `${name}-cli`, ...how], home);
  return path;
}

/** The one file for the page. */
function builtFrom(own: readonly Made[], folder: string): string {
  const files = own
    .filter(({ target }) => target.kind.some((kind) => kind === 'cdylib' || kind === 'bin'))
    .flatMap(({ filenames }) => filenames.filter((name) => name.endsWith('.wasm')));
  const [file, ...more] = new Set(files);
  if (file === undefined)
    throw new Error(
      `the crate in ${folder} makes nothing for the page. Write into its Cargo.toml:\n[lib]\ncrate-type = ["cdylib"]`,
    );
  if (more.length > 0)
    throw new Error(
      `the crate in ${folder} makes several files for the page: ${[file, ...more].join(', ')}. Make a crate of each`,
    );
  return file;
}

/**
 * The page has only to import it. A worker gets its messages while it still waits here, before whoever imports this can listen, so they
 * are kept until then. Where a server draws the page, there is nothing to start.
 */
const START = `// Written by okeru from the crate. It is written anew each time
import start from './made.js';
/** What the crate \`okeru\` has for the helper of an app: each of these is a function that the helper may call from now on. */
const begin = (made) => {
  Object.keys(made)
    .filter((name) => name.startsWith('__okeru_'))
    .forEach((name) => made[name]());
};
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const early = [];
  const keep = (event) => {
    event.stopImmediatePropagation();
    early.push(event);
  };
  addEventListener('message', keep);
  try {
    await start();
  } finally {
    setTimeout(() => {
      removeEventListener('message', keep);
      early.forEach((event) => dispatchEvent(new MessageEvent('message', event)));
    });
  }
} else if (typeof document !== 'undefined') begin(await start());
export * from './made.js';
`;
const TYPES = `// Written by okeru from the crate. It is written anew each time
export * from './made.js';
`;
const PACKAGE = `${JSON.stringify({
  name: MODULES,
  version: '0.0.0',
  private: true,
  type: 'module',
  exports: { './*': { types: './*/index.d.ts', default: './*/index.js' } },
})}\n`;

async function filesIn(folder: string): Promise<Record<string, Uint8Array>> {
  const found = await readdir(folder, { recursive: true, withFileTypes: true });
  const files = found
    .filter((one) => one.isFile())
    .map(async ({ parentPath, name }) => {
      const path = join(parentPath, name);
      return [path.slice(folder.length + 1), await readFile(path)] as const;
    });
  return Object.fromEntries(await Promise.all(files));
}

type Crate = {
  /** The crates that it is made of. */
  folders: readonly string[];
  /** Where cargo writes. */
  target: string;
} & Changed;
async function made(crate: string, folder: string, isDev: boolean, tell: Tell): Promise<Crate> {
  if (!(await isCrate(crate)))
    throw new Error(`there is no crate in ${crate}: a Cargo.toml is missing`);
  await withTarget(crate);
  const kind = ['--target', TARGET, ...(isDev ? [] : ['--release'])];
  const { all, own, folders } = await cargo(crate, ...kind);
  const file = builtFrom(own, crate);
  const program = await binder(versionOf(all, crate), tell);
  const out = await mkdtemp(join(tmpdir(), 'okeru-wasm-'));
  try {
    const how = isDev ? [] : ['--remove-name-section', '--remove-producers-section'];
    const into = ['--target', 'web', '--out-name', 'made', '--out-dir', out];
    await tool(program, [file, ...into, ...how], crate);
    const plain = await readFile(join(out, 'made.js'), 'utf8');
    const { js, without } = await withChecks(plain, file, all);
    if (without.length > 0)
      tell(
        `the values that the page gives to ${without.join(', ')} are not looked at, for this version of wasm-bindgen is not known`,
      );
    const at = join(folder, 'node_modules', ...MODULES.split('/'));
    const changed = await written(join(at, basename(crate)), {
      ...(await filesIn(out)),
      'made.js': js,
      'index.js': START,
      'index.d.ts': TYPES,
    });
    await written(at, { 'package.json': PACKAGE });
    const [target = crate] = file.split(`${sep}${TARGET}${sep}`);
    return { folders, target, ...changed };
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}

export type Wasm = { folders: readonly string[]; targets: readonly string[] } & Changed;
/** Builds the crates, and writes the modules for the app in this folder. */
export async function prepareWasm(
  crates: readonly string[],
  folder: string,
  isDev: boolean,
  tell: Tell,
): Promise<Wasm> {
  const names = crates.map((crate) => basename(crate));
  const twice = names.find((name, at) => names.indexOf(name) !== at);
  if (twice !== undefined)
    throw new Error(
      `two folders in \`wasm\` are called ${twice}, and the page imports by the name`,
    );
  // One after the other, for cargo lets only one at a time into a folder that they share
  const all = await crates.reduce<Promise<Crate[]>>(
    async (before, crate) => [...(await before), await made(crate, folder, isDev, tell)],
    Promise.resolve([]),
  );
  return {
    folders: all.flatMap(({ folders }) => folders),
    targets: all.map(({ target }) => target),
    isChanged: all.some(({ isChanged }) => isChanged),
    hasOtherTypes: all.some(({ hasOtherTypes }) => hasOtherTypes),
  };
}

/** For `okeru wasm` and `okeru-webview wasm`, where the build is not by Vite. */
export async function wasmCommand(tell: Tell): Promise<string> {
  const file = await wasmConfigIn('.');
  if (file === undefined || file.value.length === 0)
    throw new Error("say which folders are in Rust in okeru.config.ts: wasm: ['search']");
  await prepareWasm(file.value, resolve('.'), false, tell);
  const names = file.value.map((crate) => `${MODULES}/${basename(crate)}`);
  return `ready to import: ${names.join(', ')}`;
}
