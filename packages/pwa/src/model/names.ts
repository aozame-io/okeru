/** The names that many kinds of data share. What only one of them uses stays beside it. */
import { check, type InferOutput, parse, pipe, regex, transform } from 'valibot';

import { text } from './text';

/** 4,096 is the longest path of Linux. */
const PATH = { min: 1, max: 4096 };

/** Where something is on the computer that builds. */
export const DiskPath = text('DiskPath', PATH);
export type DiskPath = InferOutput<typeof DiskPath>;

/** A file, as it is called in the folder of the app: `a b/index.html`. */
export const FilePath = pipe(
  text('FilePath', PATH),
  check(
    (path) => !path.startsWith('/'),
    ({ input }) => `it starts with /. Name the file from the folder on: ${input.slice(1)}`,
  ),
);
export type FilePath = InferOutput<typeof FilePath>;
export const filePath = (path: string): FilePath => parse(FilePath, path);

/** The first page of an app. */
export const INDEX = filePath('index.html');
/** The name of the service worker, where nobody gave it another one. */
export const WORKER = filePath('sw.js');

/** The same file, as the service worker asks for it: `./a%20b/`. Three times as long where every letter is encoded. */
export const FileAddress = pipe(
  text('FileAddress', { min: 2, max: 3 * PATH.max }),
  check((address) => address.startsWith('./'), 'it has to start with ./'),
);
export type FileAddress = InferOutput<typeof FileAddress>;
export const fileAddress = (address: string): FileAddress => parse(FileAddress, address);

/** What is in a file: the start of its SHA-256. */
export const FileHash = pipe(
  text('FileHash', { min: 16, max: 16 }),
  regex(/^[\da-f]+$/u, 'it is no hash'),
);
export type FileHash = InferOutput<typeof FileHash>;
export const fileHash = (hash: string): FileHash => parse(FileHash, hash);

/** One build of an app. Another build has another one. */
const BuildId = pipe(text('BuildId', { min: 12, max: 12 }), regex(/^[\da-f]+$/u, 'it is no id'));
export type BuildId = InferOutput<typeof BuildId>;
export const buildId = (id: string): BuildId => parse(BuildId, id);

/** Where the app is served. It ends in one slash: `/`, `/app/`, `./`, `https://cdn.example.com/`. */
const Base = pipe(
  text('Base', { min: 1, max: 8192 }),
  check((base) => base.endsWith('/'), 'it has to end in /'),
);
export type Base = InferOutput<typeof Base>;
/** Where most apps are served. */
export const ROOT = parse(Base, '/');
/** Vite calls a relative base '' or './', and some write one without the slash at its end. */
export const GivenBase = pipe(
  text('GivenBase', { min: 0, max: 8192 }),
  transform((base) => (base === '' ? './' : `${base.replace(/\/+$/u, '')}/`)),
  Base,
);
export const baseOf = (base: string): Base => parse(GivenBase, base);

/** Addresses that are not files, in which `*` stands for anything: in the folder of the app (`/api/*`), or whole ones. */
export const Pattern = pipe(
  text('Pattern', { min: 1, max: 8192 }),
  check(
    (path) => !/[?#]/u.test(path),
    ({ input }) => `${input} has a ? or #, but only the address before it is compared`,
  ),
  check(
    (path) => /^(?:https?:\/\/[^/]+)?\//u.test(path),
    ({ input }) =>
      `${input} has to start with /, which is the folder of the app, or be a whole address, such as https://images.example.com/*`,
  ),
);
export type Pattern = InferOutput<typeof Pattern>;

/** Only those in the folder of the app. */
export const OwnPattern = pipe(
  Pattern,
  check(
    (path) => path.startsWith('/'),
    ({ input }) => `${input} has to start with /, which is the folder of the app`,
  ),
);
export type OwnPattern = InferOutput<typeof OwnPattern>;

/** Object.entries() forgets the brand of the keys. */
export const entriesOf = <Key extends string, Value>(
  table: Readonly<Record<Key, Value>>,
): (readonly [Key, Value])[] =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a record that was checked has only such keys
  Object.entries(table) as unknown as (readonly [Key, Value])[];
