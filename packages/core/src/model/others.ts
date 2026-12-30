/** Files that other tools and people write, of which okeru reads a part. What it does not read is not looked at. */
import {
  check,
  type InferOutput,
  fallback,
  nullish,
  object,
  pipe,
  record,
  transform,
  unknown,
} from 'valibot';

import { read } from './read';
import { text } from './text';

const Word = text('Word', { min: 1, max: 1000 });
const Script = text('Script', { min: 1, max: 100_000 });

/** An object, whose parts are looked at one by one. */
export const Table = pipe(
  unknown(),
  check((value) => !Array.isArray(value), 'it has to be an object, and is a list'),
  record(text('Key', { min: 0, max: 10_000 }), unknown()),
);

/** One that is wrong is left out, and the others count. */
const Scripts = pipe(
  Table,
  transform((all) =>
    Object.fromEntries(
      Object.entries(all).flatMap(([name, script]) => {
        const found = read(Script, script);
        return found === undefined ? [] : [[name, found] as const];
      }),
    ),
  ),
);
const Names = pipe(
  Table,
  transform((all) => Object.keys(all)),
);

export const PackageJson = pipe(
  Table,
  object({
    name: fallback(nullish(Word), undefined),
    scripts: fallback(Scripts, {}),
    dependencies: fallback(Names, []),
    devDependencies: fallback(Names, []),
  }),
);
export type PackageJson = InferOutput<typeof PackageJson>;

/** `package.json`, of which only the version is looked at. Whatever makes an app says what is wrong with one that no app can have. */
export const PackageVersion = object({ version: text('WrittenVersion', { min: 1, max: 1000 }) });

/** `.next/required-server-files.json` */
export const NextBuild = object({
  config: object({
    output: nullish(Word),
    basePath: nullish(text('BasePath', { min: 0, max: 8192 })),
  }),
});
