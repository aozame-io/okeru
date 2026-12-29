/** What finish(), the plugins and the command line are told, checked before anything is written. */
import {
  array,
  boolean,
  check,
  function_,
  lazy,
  type GenericSchema,
  type InferOutput,
  object,
  optional,
  picklist,
  pipe,
  record,
  unknown,
} from 'valibot';

import type { FinishOptions } from '../options';
import { DiskPath, FilePath, GivenBase, OwnPattern, Pattern, WORKER } from './names';
import { checked, type Checked, read } from './read';
import { amount, text } from './text';

export const How = picklist(['network-first', 'cache-first', 'stale-while-revalidate']);
export type How = InferOutput<typeof How>;

/** How old an answer may get. A hundred years are as good as always. */
export const Days = amount('Days', { min: 0, max: 36_500, whole: false });
export type Days = InferOutput<typeof Days>;
/** How many answers stay. */
export const Entries = amount('Entries', { min: 1, max: 1_000_000, whole: true });
export type Entries = InferOutput<typeof Entries>;
/** How long a slow network is waited for. */
export const Seconds = amount('Seconds', { min: 0, max: 86_400, whole: false });
export type Seconds = InferOutput<typeof Seconds>;

/** Of two forms, the one the value was meant to be, so that what is wrong is said about that one. */
const either = <const One extends GenericSchema, const Whole extends GenericSchema>(
  one: One,
  whole: Whole,
) => lazy((value): One | Whole => (typeof value === 'object' && value !== null ? whole : one));

const Keep = object({
  how: How,
  days: optional(Days),
  entries: optional(Entries),
  seconds: optional(Seconds),
  orElse: optional(FilePath),
  signedIn: optional(boolean()),
});

const Visited = object({ path: OwnPattern, signedIn: optional(boolean()) });

/** A file of the app that is needed, such as `/*.wasm`. */
const Needed = pipe(
  text('Needed', { min: 1, max: 4096 }),
  check(
    (pattern) => pattern.startsWith('/'),
    ({ input }) => `a file the app needs starts with /, such as /*.wasm, not ${input}`,
  ),
);
export type Needed = InferOutput<typeof Needed>;

const Settings = object({
  // What is in it is looked at in ../manifest.ts, where a wrong part stops nothing
  manifest: optional(record(text('Key', { min: 0, max: 1000 }), unknown())),
  icon: optional(DiskPath),
  splash: optional(
    either(boolean(), object({ dark: optional(text('Colour', { min: 1, max: 100 })) })),
  ),
  root: optional(DiskPath),
  keep: optional(record(Pattern, either(How, Keep))),
  resend: optional(array(Pattern)),
  addToWorker: optional(DiskPath),
  offline: optional(either(FilePath, record(OwnPattern, FilePath))),
  pages: optional(record(OwnPattern, FilePath)),
  ignore: optional(array(OwnPattern)),
  base: optional(GivenBase),
  needs: optional(array(Needed)),
  leaveOut: optional(function_()),
  also: optional(record(text('Address', { min: 0, max: 8192 }), DiskPath)),
  visited: optional(array(either(OwnPattern, Visited))),
  worker: optional(FilePath),
});
/** The options once they are checked. Only settingsOf() makes them. */
export type Settings = Omit<InferOutput<typeof Settings>, 'leaveOut' | 'manifest'> &
  Pick<FinishOptions, 'leaveOut' | 'manifest'>;

/** Options that code without types may have written. What does not exist stays, for settingsOf() to tell of. */
export function optionsIn(value: unknown): Checked<FinishOptions> {
  const found = checked(Settings, value);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it was checked just now
  return 'wrong' in found ? found : { value: value as FinishOptions };
}

/** Throws for an option that is wrong, and notes one that does not exist: it does nothing, and nobody would know why. */
export function settingsOf(options: FinishOptions): { settings: Settings; notes: string[] } {
  const found = checked(Settings, options);
  if ('wrong' in found) throw new Error(`okeru: ${found.wrong}`);
  const { leaveOut: _leaveOut, manifest: _manifest, ...rest } = found.value;
  const { leaveOut, manifest } = options;
  return {
    settings: {
      ...rest,
      ...(leaveOut === undefined ? {} : { leaveOut }),
      ...(manifest === undefined ? {} : { manifest }),
    },
    notes: Object.keys(options)
      .filter((name) => !(name in Settings.entries))
      .map((name) => `there is no option \`${name}\`, so it does nothing`),
  };
}

/** While developing, where a wrong option is told of somewhere else. */
export const workerOf = ({ worker }: Pick<FinishOptions, 'worker'>): FilePath =>
  read(FilePath, worker) ?? WORKER;
